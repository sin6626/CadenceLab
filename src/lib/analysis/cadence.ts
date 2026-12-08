import type {
  AudioSource,
  CadenceAnalysis,
  DspAnalysis,
  FillerEvent,
  PaceBucket,
  PaceZone,
  PauseSegment,
  RawWhisperChunk,
  ScoreBreakdown,
  ScoreGrade,
  TakeDeltaRow,
  TakeSnapshot,
  TightenedRewrite,
  TranscriptWord,
  WerDiffToken,
  WerResult,
  WhisperBackend,
} from '../../types';
import { analyzeCrossModalFusion } from './fusion';

const SINGLE_WORD_FILLERS = new Set([
  'um',
  'umm',
  'uh',
  'uhh',
  'er',
  'erm',
  'ah',
  'ahh',
  'basically',
  'actually',
  'literally',
  'honestly',
]);

const TWO_WORD_FILLERS = new Set(['you know', 'sort of', 'kind of', 'i mean']);

const GLUED_MULTI_WORD_FILLERS: Readonly<Record<string, string>> = {
  youknow: 'you know',
  sortof: 'sort of',
  kindof: 'kind of',
  imean: 'i mean',
};

/**
 * Canonical display formatter for filler phrases so multi-word crutches always
 * preserve clear word separation (e.g., "you know", "sort of") and never render glued.
 */
export function formatFillerLabel(phrase: string): string {
  const collapsed = phrase.trim().toLowerCase().replaceAll(/\s+/g, ' ');
  return GLUED_MULTI_WORD_FILLERS[collapsed] ?? collapsed;
}

export function formatFillerJumpLabel(phrase: string, startSec: number): string {
  return `${formatFillerLabel(phrase)} @${formatTime(startSec)}`;
}

// Preceding words where "like" is usually a verb/preposition rather than a verbal filler.
const NON_FILLER_BEFORE_LIKE = new Set([
  'would',
  'to',
  'look',
  'looks',
  'looked',
  'feel',
  'feels',
  'felt',
  'seem',
  'seems',
  'sound',
  'sounds',
  'act',
  'acts',
  'really',
  'dont',
  'didnt',
  'doesnt',
  'also',
  'more',
  'much',
  'something',
  'anything',
  'nothing',
  'just',
]);

export function normalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll(/['’]/g, '')
    .replaceAll(/[^a-z0-9]+/g, '')
    .trim();
}

export function classifyPaceZone(wpm: number): PaceZone {
  if (wpm < 110) return 'slow';
  if (wpm <= 165) return 'ideal';
  if (wpm <= 190) return 'fast';
  return 'rush';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Boundary parser for Whisper chunk arrays. Handles missing null timestamps,
 * multi-word chunks, reversed ranges, and timestamps exceeding audio duration.
 */
export function sanitizeWhisperChunks(
  rawChunks: readonly RawWhisperChunk[],
  durationSec: number,
): readonly Omit<TranscriptWord, 'isFiller' | 'fillerId' | 'paceZone'>[] {
  const safeDuration = Math.max(0.1, durationSec);

  // First expand multi-word chunks proportionally by character weight.
  interface ExpandedRaw {
    text: string;
    start: number | null;
    end: number | null;
  }

  const expanded: ExpandedRaw[] = [];
  for (const chunk of rawChunks) {
    const tokens = chunk.text
      .trim()
      .split(/\s+/)
      .filter((t) => t.length > 0);
    if (tokens.length === 0) continue;

    const rawStart =
      typeof chunk.timestamp[0] === 'number' && Number.isFinite(chunk.timestamp[0])
        ? chunk.timestamp[0]
        : null;
    const rawEnd =
      typeof chunk.timestamp[1] === 'number' && Number.isFinite(chunk.timestamp[1])
        ? chunk.timestamp[1]
        : null;

    if (tokens.length === 1) {
      expanded.push({ text: tokens[0] ?? '', start: rawStart, end: rawEnd });
      continue;
    }

    const totalChars = tokens.reduce((sum, t) => sum + Math.max(1, t.length), 0);
    let cursor = rawStart;
    const span = rawStart !== null && rawEnd !== null && rawEnd > rawStart ? rawEnd - rawStart : null;

    for (const token of tokens) {
      if (cursor !== null && span !== null) {
        const share = (Math.max(1, token.length) / totalChars) * span;
        const nextEnd = cursor + share;
        expanded.push({ text: token, start: cursor, end: nextEnd });
        cursor = nextEnd;
      } else {
        expanded.push({ text: token, start: cursor, end: null });
        cursor = null;
      }
    }
  }

  const cleaned: Omit<TranscriptWord, 'isFiller' | 'fillerId' | 'paceZone'>[] = [];
  let prevEnd = 0;

  for (let i = 0; i < expanded.length; i++) {
    const item = expanded[i];
    if (!item) continue;

    const nextKnownStart = (() => {
      for (let j = i + 1; j < expanded.length; j++) {
        const candidate = expanded[j]?.start;
        if (candidate !== null && candidate !== undefined) {
          return clamp(candidate, 0, safeDuration);
        }
      }
      return null;
    })();

    let startSec = item.start !== null ? clamp(item.start, 0, safeDuration) : prevEnd;
    if (startSec < prevEnd - 0.05) {
      startSec = prevEnd;
    }

    let endSec: number;
    if (item.end !== null && item.end > startSec) {
      endSec = clamp(item.end, startSec, safeDuration);
    } else if (nextKnownStart !== null && nextKnownStart > startSec) {
      endSec = Math.min(nextKnownStart, startSec + 0.65);
    } else {
      endSec = Math.min(safeDuration, startSec + 0.28);
    }

    if (endSec <= startSec) {
      endSec = Math.min(safeDuration, startSec + 0.06);
    }

    const normalized = normalizeToken(item.text);
    if (normalized.length === 0) continue;

    cleaned.push({
      index: cleaned.length,
      text: item.text,
      normalized,
      startSec,
      endSec,
    });
    prevEnd = endSec;
  }

  return cleaned;
}

export function detectFillers(
  words: readonly Omit<TranscriptWord, 'isFiller' | 'fillerId' | 'paceZone'>[],
): {
  readonly fillers: readonly FillerEvent[];
  readonly wordToFillerId: ReadonlyMap<number, string>;
} {
  const fillers: FillerEvent[] = [];
  const wordToFillerId = new Map<number, string>();

  let i = 0;
  while (i < words.length) {
    const curr = words[i];
    if (!curr) {
      i++;
      continue;
    }

    const next = words[i + 1];
    if (next) {
      const pair = `${curr.normalized} ${next.normalized}`;
      if (TWO_WORD_FILLERS.has(pair) && next.startSec - curr.endSec < 0.7) {
        const id = `filler-${fillers.length + 1}`;
        fillers.push({
          id,
          phrase: pair,
          startSec: curr.startSec,
          endSec: next.endSec,
          wordIndices: [curr.index, next.index],
        });
        wordToFillerId.set(curr.index, id);
        wordToFillerId.set(next.index, id);
        i += 2;
        continue;
      }
    }

    const gluedCanonical = GLUED_MULTI_WORD_FILLERS[curr.normalized];
    let matchedSingle = SINGLE_WORD_FILLERS.has(curr.normalized) || gluedCanonical !== undefined;

    if (!matchedSingle && curr.normalized === 'like') {
      const prev = i > 0 ? words[i - 1] : undefined;
      const prevHadComma = prev ? /[,;—–-]$/.test(prev.text) : true;
      const currHasComma = /[,;—–-]$/.test(curr.text);
      const prevIsNonFiller = prev ? NON_FILLER_BEFORE_LIKE.has(prev.normalized) : false;
      const nextWord = next?.normalized ?? '';
      const looksLikeDisfluency =
        prevHadComma ||
        currHasComma ||
        (!prevIsNonFiller &&
          nextWord.length > 0 &&
          ['our', 'the', 'a', 'this', 'that', 'we', 'i', 'it', 'once', 'when', 'super', 'really'].includes(
            nextWord,
          ));
      matchedSingle = looksLikeDisfluency;
    }

    if (matchedSingle) {
      const id = `filler-${fillers.length + 1}`;
      fillers.push({
        id,
        phrase: formatFillerLabel(gluedCanonical ?? curr.normalized),
        startSec: curr.startSec,
        endSec: curr.endSec,
        wordIndices: [curr.index],
      });
      wordToFillerId.set(curr.index, id);
    }

    i++;
  }

  return { fillers, wordToFillerId };
}

export function computeRollingPace(
  words: readonly Pick<TranscriptWord, 'startSec' | 'endSec'>[],
  durationSec: number,
  windowSec: number = 3.0,
  stepSec: number = 0.5,
): readonly PaceBucket[] {
  if (durationSec <= 0) return [];
  const buckets: PaceBucket[] = [];
  const halfWin = windowSec * 0.5;

  for (let start = 0; start < durationSec; start += stepSec) {
    const end = Math.min(durationSec, start + stepSec);
    const center = (start + end) * 0.5;
    const winStart = Math.max(0, center - halfWin);
    const winEnd = Math.min(durationSec, center + halfWin);
    const effectiveSpan = Math.max(1.5, winEnd - winStart);

    let wordsInWindow = 0;
    for (const w of words) {
      const wMid = (w.startSec + w.endSec) * 0.5;
      if (wMid >= winStart && wMid <= winEnd) {
        wordsInWindow++;
      }
    }

    const wpm = Math.round((wordsInWindow / effectiveSpan) * 60);
    buckets.push({
      startSec: start,
      endSec: end,
      wpm,
      zone: classifyPaceZone(wpm),
    });
  }

  return buckets;
}

export function computeCadenceScore(params: {
  readonly avgWpm: number;
  readonly peakWpm: number;
  readonly fillersPerMin: number;
  readonly pauseRatio: number;
  readonly stallCount: number;
  readonly longestStallSec?: number;
  readonly rangeSemitones: number;
  readonly hasPitchData: boolean;
  readonly wordCount: number;
}): ScoreBreakdown {
  const weights = {
    pace: 0.35,
    filler: 0.3,
    pause: 0.2,
    expressiveness: 0.15,
  } as const;

  if (params.wordCount === 0) {
    return {
      total: 0,
      grade: 'High Friction',
      paceScore: 0,
      fillerScore: 0,
      pauseScore: 0,
      expressivenessScore: 0,
      weights,
      notes: ['No speech tokens detected. Check microphone level or audio clarity.'],
    };
  }

  // 1. Pace score (ideal 130-160 WPM; moderate penalty outside, extra penalty for >195 WPM spikes)
  let paceScore = 100;
  if (params.avgWpm > 160) {
    paceScore -= (params.avgWpm - 160) * 0.85;
  } else if (params.avgWpm < 130) {
    paceScore -= (130 - params.avgWpm) * 0.8;
  }
  if (params.peakWpm > 195) {
    paceScore -= (params.peakWpm - 195) * 0.35;
  }
  paceScore = Math.round(clamp(paceScore, 10, 100));

  // 2. Filler score (0 fillers/min = 100, each filler/min removes ~6 points)
  const fillerScore = Math.round(clamp(100 - params.fillersPerMin * 5.8, 10, 100));

  // 3. Pause score (ideal pause ratio 0.08 - 0.24, zero stalls >= 2.0s)
  let pauseScore = 100;
  if (params.pauseRatio < 0.06) {
    pauseScore -= (0.06 - params.pauseRatio) * 550;
  } else if (params.pauseRatio > 0.28) {
    pauseScore -= (params.pauseRatio - 0.28) * 180;
  }
  pauseScore -= params.stallCount * 22;
  pauseScore = Math.round(clamp(pauseScore, 10, 100));

  // 4. Pitch expressiveness (4.5 - 11.5 semitones ideal; monotone < 3.5 penalized)
  let expressivenessScore = 78;
  if (params.hasPitchData) {
    if (params.rangeSemitones >= 4.5 && params.rangeSemitones <= 12) {
      expressivenessScore = 96;
    } else if (params.rangeSemitones < 4.5) {
      expressivenessScore = 96 - (4.5 - params.rangeSemitones) * 14;
    } else {
      expressivenessScore = 96 - (params.rangeSemitones - 12) * 3;
    }
  }
  expressivenessScore = Math.round(clamp(expressivenessScore, 20, 100));

  const total = Math.round(
    paceScore * weights.pace +
      fillerScore * weights.filler +
      pauseScore * weights.pause +
      expressivenessScore * weights.expressiveness,
  );

  const subDimensions: readonly {
    readonly dim: 'fillers' | 'pauses' | 'pace' | 'pitch';
    readonly score: number;
  }[] = [
    { dim: 'fillers', score: fillerScore },
    { dim: 'pauses', score: pauseScore },
    { dim: 'pace', score: paceScore },
    { dim: 'pitch', score: expressivenessScore },
  ];
  const lowestSub = [...subDimensions].sort((a, b) => a.score - b.score)[0];
  const severelyLowCount = subDimensions.filter((d) => d.score < 55).length;

  let grade: ScoreGrade;
  if (total >= 85) {
    grade = 'Broadcast Ready';
  } else if (total >= 70) {
    grade = 'Strong Cadence';
  } else if (total < 40 && severelyLowCount >= 3) {
    grade = 'High Friction';
  } else if (lowestSub && lowestSub.score < 70) {
    switch (lowestSub.dim) {
      case 'fillers':
        grade = 'Trim Fillers';
        break;
      case 'pauses':
        grade = 'Fix Stalls';
        break;
      case 'pace':
        grade = params.avgWpm > 165 ? 'Ease Pace' : 'Pick Up Pace';
        break;
      case 'pitch':
        grade = 'Add Inflection';
        break;
    }
  } else {
    grade = 'Needs Polish';
  }

  interface RankedNote {
    readonly dim: 'fillers' | 'pauses' | 'pace' | 'pitch';
    readonly penalty: number;
    readonly text: string;
  }

  const rankedNotes: RankedNote[] = [];

  if (params.fillersPerMin > 3) {
    rankedNotes.push({
      dim: 'fillers',
      penalty: 100 - fillerScore,
      text: `Filler density (${params.fillersPerMin.toFixed(1)}/min) interrupts phrasing; trim verbal crutches.`,
    });
  }

  const stallDurationTag =
    params.longestStallSec !== undefined && params.longestStallSec >= 2.0
      ? `(${params.longestStallSec.toFixed(1)}s)`
      : '(>2.0s)';

  if (params.stallCount > 0) {
    rankedNotes.push({
      dim: 'pauses',
      penalty: 100 - pauseScore,
      text: `Detected ${params.stallCount} dead-air stall${params.stallCount > 1 ? 's' : ''} ${stallDurationTag} inside speech.`,
    });
  } else if (params.pauseRatio < 0.05) {
    rankedNotes.push({
      dim: 'pauses',
      penalty: 100 - pauseScore,
      text: 'Almost no breathing pauses detected; add 0.8s beats after key claims.',
    });
  } else if (params.pauseRatio > 0.28) {
    rankedNotes.push({
      dim: 'pauses',
      penalty: 100 - pauseScore,
      text: `High silence ratio (${Math.round(params.pauseRatio * 100)}%) breaks delivery momentum.`,
    });
  }

  if (params.avgWpm > 175) {
    rankedNotes.push({
      dim: 'pace',
      penalty: 100 - paceScore,
      text: `Average pace (${params.avgWpm} WPM, peak ${params.peakWpm}) runs above the 130–160 WPM clarity band.`,
    });
  } else if (params.avgWpm < 115) {
    rankedNotes.push({
      dim: 'pace',
      penalty: 100 - paceScore,
      text: `Average pace (${params.avgWpm} WPM) trails the 130–160 WPM clarity band.`,
    });
  } else if (params.peakWpm > 195 && total < 85) {
    rankedNotes.push({
      dim: 'pace',
      penalty: 100 - paceScore,
      text: `Average pace (${params.avgWpm} WPM) is steady, though 3s bursts peak at ${params.peakWpm} WPM.`,
    });
  } else {
    rankedNotes.push({
      dim: 'pace',
      penalty: 0,
      text: `Average pace (${params.avgWpm} WPM) sits close to the ideal executive range.`,
    });
  }

  if (params.hasPitchData && params.rangeSemitones < 3.5) {
    rankedNotes.push({
      dim: 'pitch',
      penalty: 100 - expressivenessScore,
      text: `Narrow pitch spread (${params.rangeSemitones.toFixed(1)} st) risks sounding monotone.`,
    });
  }

  rankedNotes.sort((a, b) => b.penalty - a.penalty);

  const notes: string[] = [];
  const topDrag = rankedNotes[0];
  if (
    topDrag &&
    topDrag.dim === 'fillers' &&
    topDrag.penalty > 0 &&
    params.stallCount > 0
  ) {
    notes.push(
      `Filler density (${params.fillersPerMin.toFixed(1)}/min) and ${params.stallCount} dead-air stall${params.stallCount > 1 ? 's' : ''} ${stallDurationTag} are the main score drags.`,
    );
  }
  for (const item of rankedNotes) {
    if (!notes.includes(item.text)) {
      notes.push(item.text);
    }
  }

  return {
    total,
    grade,
    paceScore,
    fillerScore,
    pauseScore,
    expressivenessScore,
    weights,
    notes,
  };
}

/**
 * Deterministic delivery cleanup: strips detected filler words, tidies orphaned
 * punctuation, and inserts breath-sized [PAUSE] cues at sentence boundaries or
 * long run-on stretches (>16 words).
 */
export function generateTightenedScript(
  words: readonly TranscriptWord[],
  pauses: readonly PauseSegment[],
): TightenedRewrite {
  const kept: TranscriptWord[] = [];
  const removedFillerIds = new Set<string>();
  let removedFillerWords = 0;

  for (const word of words) {
    if (word.isFiller) {
      removedFillerWords++;
      if (word.fillerId) removedFillerIds.add(word.fillerId);
      continue;
    }
    kept.push(word);
  }

  const removedFillers = removedFillerIds.size > 0 ? removedFillerIds.size : removedFillerWords;

  if (kept.length === 0) {
    return {
      script: '',
      removedFillers,
      insertedPauseCues: 0,
      beats: [],
    };
  }

  const beats: string[] = [];
  let currentBeat: string[] = [];

  const flushBeat = () => {
    if (currentBeat.length === 0) return;
    let text = currentBeat.join(' ').replaceAll(/\s+([,.;!?])/g, '$1');
    text = text.replace(/^[,;:\s]+/, '').replace(/[,;:\s]+$/, '').trim();
    text = text.replaceAll(/,\s*,+/g, ',');
    if (text.length > 0) {
      text = text.charAt(0).toUpperCase() + text.slice(1);
      if (!/[.!?]$/.test(text)) {
        text = `${text}.`;
      }
      beats.push(text);
    }
    currentBeat = [];
  };

  const MIN_ORPHAN_WORDS = 5;

  const wordsUntilNextNaturalStop = (fromKeptIdx: number): number => {
    let count = 0;
    for (let k = fromKeptIdx; k < kept.length; k++) {
      const w = kept[k];
      if (!w) break;
      count++;
      if (/[.!?]$/.test(w.text)) break;
      const nxt = kept[k + 1];
      if (nxt) {
        const hasRealPause = pauses.some(
          (p) => p.startSec >= w.endSec - 0.15 && p.endSec <= nxt.startSec + 0.15,
        );
        const consecutiveGap = nxt.index === w.index + 1 ? nxt.startSec - w.endSec : 0;
        if (hasRealPause || consecutiveGap >= 0.85) break;
      }
    }
    return count;
  };

  for (let i = 0; i < kept.length; i++) {
    const word = kept[i];
    if (!word) continue;

    const next = kept[i + 1];
    const skippedFillerAfter = next !== undefined && next.index > word.index + 1;
    const skippedFillerWordCount = next ? Math.max(0, next.index - word.index - 1) : 0;
    const skippedFillerBefore = i > 0 ? word.index > (kept[i - 1]?.index ?? -1) + 1 : word.index > 0;
    const hadCommaBeforeFiller = skippedFillerAfter && /[,;]$/.test(word.text);

    // Strip orphaned commas adjacent to removed filler phrases (e.g. "how, like, our" -> "how our").
    let cleanedText = word.text;
    if (currentBeat.length === 0 || skippedFillerBefore) {
      cleanedText = cleanedText.replace(/^[,;]+/, '');
    }
    if (skippedFillerAfter && /[,;]$/.test(cleanedText)) {
      cleanedText = cleanedText.replace(/[,;]+$/, '');
    }

    if (cleanedText.length > 0) {
      currentBeat.push(cleanedText);
    }

    const hasTerminalPunct = /[.!?]$/.test(cleanedText);
    // Only count an acoustic gap when the two words were actually consecutive (not separated by a stripped filler).
    const gapToNext = next && !skippedFillerAfter ? next.startSec - word.endSec : 0;
    const coincidesWithPause =
      next !== undefined &&
      pauses.some((p) => p.startSec >= word.endSec - 0.15 && p.endSec <= next.startSec + 0.15);

    const remainingBeforeStop = next ? wordsUntilNextNaturalStop(i + 1) : 0;
    const hasEnoughTail = remainingBeforeStop >= MIN_ORPHAN_WORDS;

    const isClauseBreakAtFillerCluster =
      hasEnoughTail && currentBeat.length >= 10 && hadCommaBeforeFiller && skippedFillerWordCount >= 2;

    const isClauseBreakAtLimit =
      hasEnoughTail &&
      currentBeat.length >= 14 &&
      ([',', ';'].some((ch) => cleanedText.endsWith(ch)) ||
        ['and', 'because', 'when', 'while', 'which', 'so', 'but'].includes(
          next?.normalized ?? '',
        ));

    const hitHardLimitWithoutOrphan = hasEnoughTail && currentBeat.length >= 20;

    if (
      hasTerminalPunct ||
      coincidesWithPause ||
      gapToNext >= 0.85 ||
      isClauseBreakAtFillerCluster ||
      isClauseBreakAtLimit ||
      hitHardLimitWithoutOrphan
    ) {
      flushBeat();
    }
  }

  flushBeat();

  const script = beats.join('\n[PAUSE 0.8s]\n');
  return {
    script,
    removedFillers,
    insertedPauseCues: Math.max(0, beats.length - 1),
    beats,
  };
}

function tokenizeForWer(text: string): string[] {
  return text
    .toLowerCase()
    .replaceAll(/[-/]/g, ' ')
    .replaceAll(/['’]/g, '')
    .replaceAll(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0);
}

/**
 * Standard dynamic-programming Word Error Rate (Levenshtein distance over tokens)
 * with backtrace alignment for the Failure Lab diff visualizer.
 */
export function computeWer(referenceText: string, hypothesisText: string): WerResult {
  const ref = tokenizeForWer(referenceText);
  const hyp = tokenizeForWer(hypothesisText);
  const m = ref.length;
  const n = hyp.length;

  if (m === 0) {
    return {
      wer: n > 0 ? 1 : 0,
      accuracyPct: n > 0 ? 0 : 100,
      substitutions: 0,
      deletions: 0,
      insertions: n,
      referenceWordCount: 0,
      hypothesisWordCount: n,
      diffTokens: hyp.map((h) => ({ op: 'ins', reference: null, hypothesis: h })),
    };
  }

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) {
    const row = dp[i];
    if (row) row[0] = i;
  }
  for (let j = 0; j <= n; j++) {
    const row0 = dp[0];
    if (row0) row0[j] = j;
  }

  for (let i = 1; i <= m; i++) {
    const row = dp[i];
    const prevRow = dp[i - 1];
    if (!row || !prevRow) continue;
    for (let j = 1; j <= n; j++) {
      const same = ref[i - 1] === hyp[j - 1];
      const subCost = (prevRow[j - 1] ?? 0) + (same ? 0 : 1);
      const delCost = (prevRow[j] ?? 0) + 1;
      const insCost = (row[j - 1] ?? 0) + 1;
      row[j] = Math.min(subCost, delCost, insCost);
    }
  }

  const diffReversed: WerDiffToken[] = [];
  let i = m;
  let j = n;
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;

  while (i > 0 || j > 0) {
    const cur = dp[i]?.[j] ?? 0;
    if (i > 0 && j > 0 && ref[i - 1] === hyp[j - 1] && (dp[i - 1]?.[j - 1] ?? 0) === cur) {
      diffReversed.push({ op: 'match', reference: ref[i - 1] ?? null, hypothesis: hyp[j - 1] ?? null });
      i--;
      j--;
    } else if (i > 0 && j > 0 && (dp[i - 1]?.[j - 1] ?? 0) + 1 === cur) {
      diffReversed.push({ op: 'sub', reference: ref[i - 1] ?? null, hypothesis: hyp[j - 1] ?? null });
      substitutions++;
      i--;
      j--;
    } else if (i > 0 && (dp[i - 1]?.[j] ?? 0) + 1 === cur) {
      diffReversed.push({ op: 'del', reference: ref[i - 1] ?? null, hypothesis: null });
      deletions++;
      i--;
    } else {
      diffReversed.push({ op: 'ins', reference: null, hypothesis: hyp[j - 1] ?? null });
      insertions++;
      j--;
    }
  }

  const edits = substitutions + deletions + insertions;
  const wer = edits / m;
  const accuracyPct = Math.max(0, Math.round((1 - wer) * 1000) / 10);

  return {
    wer,
    accuracyPct,
    substitutions,
    deletions,
    insertions,
    referenceWordCount: m,
    hypothesisWordCount: n,
    diffTokens: diffReversed.reverse(),
  };
}

export function analyzeCadence(params: {
  readonly transcriptText: string;
  readonly rawChunks: readonly RawWhisperChunk[];
  readonly dsp: DspAnalysis;
  readonly groundTruth?: string;
}): CadenceAnalysis {
  const { dsp, rawChunks, transcriptText, groundTruth } = params;
  const sanitized = sanitizeWhisperChunks(rawChunks, dsp.durationSec);
  const { fillers, wordToFillerId } = detectFillers(sanitized);
  const paceBuckets = computeRollingPace(sanitized, dsp.durationSec);

  const words: TranscriptWord[] = sanitized.map((w) => {
    const mid = (w.startSec + w.endSec) * 0.5;
    const bucket = paceBuckets.find((b) => mid >= b.startSec && mid <= b.endSec);
    const fillerId = wordToFillerId.get(w.index) ?? null;
    return {
      ...w,
      isFiller: fillerId !== null,
      fillerId,
      paceZone: bucket?.zone ?? 'ideal',
    };
  });

  const durationMin = Math.max(1 / 60, dsp.durationSec / 60);
  const activeMin = Math.max(1 / 60, (dsp.speechSec > 0.5 ? dsp.speechSec : dsp.durationSec) / 60);

  const avgWpm = Math.round(words.length / durationMin);
  const activeWpm = Math.round(words.length / activeMin);
  const peakWpm = paceBuckets.reduce((max, b) => Math.max(max, b.wpm), 0);
  const fillersPerMin = Math.round((fillers.length / durationMin) * 10) / 10;

  const fillerCountsMap = new Map<string, number>();
  for (const filler of fillers) {
    fillerCountsMap.set(filler.phrase, (fillerCountsMap.get(filler.phrase) ?? 0) + 1);
  }
  const topFillerCounts = [...fillerCountsMap.entries()]
    .map(([phrase, count]) => ({ phrase, count }))
    .sort((a, b) => b.count - a.count);

  const rushedBuckets = paceBuckets.filter((b) => b.zone === 'rush' || b.zone === 'fast').length;
  const rushedPct =
    paceBuckets.length > 0 ? Math.round((rushedBuckets / paceBuckets.length) * 100) : 0;

  const longestStallSec = dsp.pauses
    .filter((p) => p.kind === 'stall')
    .reduce((max, p) => Math.max(max, p.durationSec), 0);

  const score = computeCadenceScore({
    avgWpm,
    peakWpm,
    fillersPerMin,
    pauseRatio: dsp.pauseRatio,
    stallCount: dsp.stallCount,
    longestStallSec: longestStallSec > 0 ? longestStallSec : undefined,
    rangeSemitones: dsp.pitchStats.rangeSemitones,
    hasPitchData: dsp.pitchStats.medianHz !== null,
    wordCount: words.length,
  });

  const tightened = generateTightenedScript(words, dsp.pauses);
  const wer =
    groundTruth && groundTruth.trim().length > 0
      ? computeWer(groundTruth, transcriptText.trim() || words.map((w) => w.text).join(' '))
      : null;

  const fusion = analyzeCrossModalFusion({
    words,
    fillers,
    paceBuckets,
    dsp,
  });

  return {
    transcriptText: transcriptText.trim() || words.map((w) => w.text).join(' '),
    words,
    fillers,
    topFillerCounts,
    fillersPerMin,
    avgWpm,
    activeWpm,
    peakWpm,
    paceBuckets,
    rushedPct,
    score,
    tightened,
    wer,
    fusion,
  };
}

export function createTakeSnapshot(params: {
  readonly label: string;
  readonly source: AudioSource;
  readonly dsp: DspAnalysis;
  readonly cadence: CadenceAnalysis;
}): TakeSnapshot {
  const { label, source, dsp, cadence } = params;
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    label,
    savedAt: Date.now(),
    sourceTitle: source.title,
    durationSec: dsp.durationSec,
    scoreTotal: cadence.score.total,
    avgWpm: cadence.avgWpm,
    peakWpm: cadence.peakWpm,
    fillersPerMin: cadence.fillersPerMin,
    fillerCount: cadence.fillers.length,
    stallCount: dsp.stallCount,
    pauseRatio: dsp.pauseRatio,
    pitchRangeSemitones: dsp.pitchStats.rangeSemitones,
    snrDb: dsp.snrDb,
  };
}

function formatSigned(value: number, decimals: number = 0, suffix: string = ''): string {
  const rounded = Number(value.toFixed(decimals));
  const prefix = rounded > 0 ? '+' : '';
  return `${prefix}${rounded.toFixed(decimals)}${suffix}`;
}

export function computeTakeDelta(takeA: TakeSnapshot, takeB: TakeSnapshot): readonly TakeDeltaRow[] {
  const distFromIdealWpm = (wpm: number) => Math.abs(wpm - 145);
  const wpmDelta = takeB.avgWpm - takeA.avgWpm;
  const wpmImproved =
    Math.abs(distFromIdealWpm(takeB.avgWpm) - distFromIdealWpm(takeA.avgWpm)) < 3
      ? null
      : distFromIdealWpm(takeB.avgWpm) < distFromIdealWpm(takeA.avgWpm);

  const scoreDelta = takeB.scoreTotal - takeA.scoreTotal;
  const fillerDelta = takeB.fillersPerMin - takeA.fillersPerMin;
  const peakDelta = takeB.peakWpm - takeA.peakWpm;
  const stallDelta = takeB.stallCount - takeA.stallCount;
  const pitchDelta = takeB.pitchRangeSemitones - takeA.pitchRangeSemitones;

  return [
    {
      metric: 'Cadence Score',
      unit: '/100',
      takeA: takeA.scoreTotal,
      takeB: takeB.scoreTotal,
      delta: scoreDelta,
      improved: scoreDelta === 0 ? null : scoreDelta > 0,
      formattedA: `${takeA.scoreTotal}`,
      formattedB: `${takeB.scoreTotal}`,
      formattedDelta: formatSigned(scoreDelta, 0, ' pts'),
    },
    {
      metric: 'Average Pace',
      unit: 'WPM',
      takeA: takeA.avgWpm,
      takeB: takeB.avgWpm,
      delta: wpmDelta,
      improved: wpmImproved,
      formattedA: `${takeA.avgWpm} WPM`,
      formattedB: `${takeB.avgWpm} WPM`,
      formattedDelta: formatSigned(wpmDelta, 0, ' WPM'),
    },
    {
      metric: 'Peak 3s Pace',
      unit: 'WPM',
      takeA: takeA.peakWpm,
      takeB: takeB.peakWpm,
      delta: peakDelta,
      improved: peakDelta === 0 ? null : Math.abs(takeB.peakWpm - 155) < Math.abs(takeA.peakWpm - 155),
      formattedA: `${takeA.peakWpm} WPM`,
      formattedB: `${takeB.peakWpm} WPM`,
      formattedDelta: formatSigned(peakDelta, 0, ' WPM'),
    },
    {
      metric: 'Filler Density',
      unit: '/min',
      takeA: takeA.fillersPerMin,
      takeB: takeB.fillersPerMin,
      delta: fillerDelta,
      improved: Math.abs(fillerDelta) < 0.05 ? null : fillerDelta < 0,
      formattedA: `${takeA.fillersPerMin.toFixed(1)}/min`,
      formattedB: `${takeB.fillersPerMin.toFixed(1)}/min`,
      formattedDelta: formatSigned(fillerDelta, 1, '/min'),
    },
    {
      metric: 'Dead-Air Stalls (>2s)',
      unit: 'count',
      takeA: takeA.stallCount,
      takeB: takeB.stallCount,
      delta: stallDelta,
      improved: stallDelta === 0 ? null : stallDelta < 0,
      formattedA: `${takeA.stallCount}`,
      formattedB: `${takeB.stallCount}`,
      formattedDelta: formatSigned(stallDelta, 0),
    },
    {
      metric: 'Pitch Expressiveness',
      unit: 'semitones',
      takeA: takeA.pitchRangeSemitones,
      takeB: takeB.pitchRangeSemitones,
      delta: pitchDelta,
      improved:
        Math.abs(pitchDelta) < 0.2
          ? null
          : Math.abs(takeB.pitchRangeSemitones - 7.5) < Math.abs(takeA.pitchRangeSemitones - 7.5),
      formattedA: `${takeA.pitchRangeSemitones.toFixed(1)} st`,
      formattedB: `${takeB.pitchRangeSemitones.toFixed(1)} st`,
      formattedDelta: formatSigned(pitchDelta, 1, ' st'),
    },
  ];
}

export function formatTime(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

export function formatMarkdownReport(params: {
  readonly source: AudioSource;
  readonly dsp: DspAnalysis;
  readonly cadence: CadenceAnalysis;
  readonly backend?: WhisperBackend;
  readonly inferenceMs?: number;
}): string {
  const { source, dsp, cadence, backend, inferenceMs } = params;
  const lines = [
    `# CadenceLab Diagnostic Report — ${source.title}`,
    '',
    `- **Duration:** ${dsp.durationSec.toFixed(2)}s`,
    `- **Cadence Score:** ${cadence.score.total}/100 (${cadence.score.grade})`,
    `- **Speaking Pace:** ${cadence.avgWpm} WPM avg | ${cadence.peakWpm} WPM peak (3s rolling)`,
    `- **Filler Density:** ${cadence.fillersPerMin.toFixed(1)}/min (${cadence.fillers.length} detected)`,
    `- **Pauses:** ${(dsp.pauseRatio * 100).toFixed(1)}% ratio | ${dsp.deliberatePauseCount} deliberate | ${dsp.stallCount} stalls (>2.0s)`,
    `- **Pitch Spread:** ${dsp.pitchStats.rangeSemitones.toFixed(1)} semitones (median ${dsp.pitchStats.medianHz ? `${Math.round(dsp.pitchStats.medianHz)} Hz` : 'n/a'})`,
    `- **Acoustic Quality:** ~${dsp.snrDb.toFixed(1)} dB SNR | ${(dsp.clippingRatio * 100).toFixed(2)}% clipped`,
    backend
      ? `- **Local AI Engine:** Xenova/whisper-tiny.en (${backend.toUpperCase()}${inferenceMs ? `, ${Math.round(inferenceMs)} ms` : ''})`
      : '- **Local AI Engine:** Xenova/whisper-tiny.en (browser-local)',
    '',
    '## Diagnostic Transcript',
    '',
    cadence.transcriptText,
    '',
    '## Tightened Delivery Script',
    '',
    cadence.tightened.script || '(No speech tokens available)',
  ];

  if (
    cadence.fusion.acousticHesitations.length > 0 ||
    cadence.fusion.coachingMoments.length > 0
  ) {
    lines.push('', '## Cross-Modal Acoustic-Lexical Fusion', '');
    lines.push(
      `- **Un-transcribed Acoustic Hesitations:** ${cadence.fusion.acousticHesitations.length}`,
    );
    for (const moment of cadence.fusion.coachingMoments) {
      lines.push(
        `- **${moment.label}** (${formatTime(moment.startSec)}–${formatTime(moment.endSec)}): ${moment.summary}`,
      );
    }
  }

  if (cadence.wer) {
    lines.push(
      '',
      '## Ground-Truth WER Evaluation',
      '',
      `- **Word Error Rate:** ${(cadence.wer.wer * 100).toFixed(1)}% (${cadence.wer.accuracyPct.toFixed(1)}% word accuracy)`,
      `- **Breakdown:** ${cadence.wer.substitutions} substitutions, ${cadence.wer.deletions} deletions, ${cadence.wer.insertions} insertions over ${cadence.wer.referenceWordCount} reference words`,
    );
  }

  return `${lines.join('\n')}\n`;
}

export function formatJsonReport(params: {
  readonly source: AudioSource;
  readonly dsp: DspAnalysis;
  readonly cadence: CadenceAnalysis;
  readonly backend?: WhisperBackend;
  readonly inferenceMs?: number;
}): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      source: params.source,
      engine: {
        model: 'Xenova/whisper-tiny.en',
        backend: params.backend ?? null,
        inferenceMs: params.inferenceMs ?? null,
      },
      dsp: {
        durationSec: params.dsp.durationSec,
        snrDb: Number(params.dsp.snrDb.toFixed(2)),
        clippingRatio: Number(params.dsp.clippingRatio.toFixed(5)),
        pauseRatio: Number(params.dsp.pauseRatio.toFixed(4)),
        deliberatePauseCount: params.dsp.deliberatePauseCount,
        stallCount: params.dsp.stallCount,
        pauses: params.dsp.pauses,
        pitchStats: params.dsp.pitchStats,
      },
      cadence: {
        score: params.cadence.score,
        avgWpm: params.cadence.avgWpm,
        activeWpm: params.cadence.activeWpm,
        peakWpm: params.cadence.peakWpm,
        fillersPerMin: params.cadence.fillersPerMin,
        fillers: params.cadence.fillers,
        transcriptText: params.cadence.transcriptText,
        tightenedScript: params.cadence.tightened.script,
        fusion: params.cadence.fusion,
        wer: params.cadence.wer,
      },
    },
    null,
    2,
  );
}
