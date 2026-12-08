import type {
  AcousticHesitation,
  CrossModalFusion,
  DspAnalysis,
  FillerEvent,
  PaceBucket,
  PitchPoint,
  ProsodyCoachingMoment,
  RmsFrame,
  TranscriptWord,
} from '../../types';

const MIN_UNTRANSCRIBED_GAP_SEC = 0.22;
const MAX_UNTRANSCRIBED_GAP_SEC = 1.8;
const EDGE_SCAN_WINDOW_SEC = 1.8;
const EDGE_INSET_SEC = 0.02;
const MIN_VOICED_HESITATION_SEC = 0.16;
const MIN_HESITATION_CLARITY = 0.62;
const MAX_HESITATION_PITCH_STD_ST = 1.4;
const PITCH_HOP_SEC = 0.05;

const RUSH_MONOTONE_MIN_WPM = 180;
const RUSH_MONOTONE_MIN_SPAN_SEC = 2.0;
const RUSH_MONOTONE_MAX_SPREAD_ST = 2.8;
const RUSH_MONOTONE_SLICE_SEC = 3.5;

const UPTALK_TAIL_WINDOW_SEC = 0.35;
const UPTALK_MIN_RISE_ST = 2.2;
const UPTALK_MAX_RISE_ST = 9.5; // Guard against YIN octave-doubling artifacts (~12 st)
const UPTALK_MIN_SENTENCE_WORDS = 4;

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[idx] ?? 0;
}

function standardDeviation(values: readonly number[]): number {
  if (values.length < 2) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  const mean = sum / values.length;
  let sq = 0;
  for (const v of values) {
    const d = v - mean;
    sq += d * d;
  }
  return Math.sqrt(sq / values.length);
}

function computeSpreadSemitones(points: readonly PitchPoint[]): number | null {
  const semitones: number[] = [];
  for (const pt of points) {
    if (pt.semitone !== null && Number.isFinite(pt.semitone)) {
      semitones.push(pt.semitone);
    }
  }
  if (semitones.length < 4) return null;
  semitones.sort((a, b) => a - b);
  const p10 = percentile(semitones, 0.1);
  const p90 = percentile(semitones, 0.9);
  return Math.max(0, p90 - p10);
}

function getLocalRmsAt(rmsFrames: readonly RmsFrame[], timeSec: number): RmsFrame | null {
  if (rmsFrames.length === 0) return null;
  // Binary search for nearest RMS frame in O(log n).
  let lo = 0;
  let hi = rmsFrames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((rmsFrames[mid]?.timeSec ?? 0) < timeSec) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const curr = rmsFrames[lo] ?? null;
  const prev = lo > 0 ? (rmsFrames[lo - 1] ?? null) : null;
  if (!prev || !curr) return curr ?? prev;
  return Math.abs(prev.timeSec - timeSec) <= Math.abs(curr.timeSec - timeSec) ? prev : curr;
}

interface CandidateGap {
  readonly startSec: number;
  readonly endSec: number;
}

/**
 * Cross-modal Acoustic Hesitation Catcher:
 * Scans un-transcribed intervals between Whisper word timestamps (plus leading/trailing
 * margins) to locate sustained, high-clarity, flat-pitch vocalizations ("ummm / uhhh")
 * that Whisper's clean-caption training stripped out of the text transcript.
 */
export function detectAcousticHesitations(params: {
  readonly words: readonly TranscriptWord[];
  readonly dsp: DspAnalysis;
}): readonly AcousticHesitation[] {
  const { words, dsp } = params;
  if (
    words.length === 0 ||
    dsp.durationSec <= 0 ||
    dsp.pitchTrack.length === 0 ||
    dsp.rmsFrames.length === 0
  ) {
    return [];
  }

  const sortedRms = dsp.rmsFrames.map((f) => f.rms).sort((a, b) => a - b);
  const noiseFloorRms = Math.max(1e-5, percentile(sortedRms, 0.12));
  const speechPeakRms = Math.max(noiseFloorRms, percentile(sortedRms, 0.9));
  if (speechPeakRms <= 0.01) return [];

  const dynamicRatio = speechPeakRms / noiseFloorRms;
  const elevatedRmsThreshold =
    dynamicRatio > 2.2
      ? Math.max(0.014, noiseFloorRms * 1.65, speechPeakRms * 0.14)
      : Math.max(0.018, noiseFloorRms * 1.35, speechPeakRms * 0.25);

  const gaps: CandidateGap[] = [];

  const firstWord = words[0];
  if (firstWord && firstWord.startSec >= MIN_UNTRANSCRIBED_GAP_SEC) {
    const startSec = Math.max(0, firstWord.startSec - EDGE_SCAN_WINDOW_SEC);
    const endSec = firstWord.startSec - EDGE_INSET_SEC;
    if (endSec - startSec >= MIN_VOICED_HESITATION_SEC) {
      gaps.push({ startSec, endSec });
    }
  }

  for (let i = 0; i < words.length - 1; i++) {
    const curr = words[i];
    const next = words[i + 1];
    if (!curr || !next) continue;
    const rawGap = next.startSec - curr.endSec;
    if (rawGap >= MIN_UNTRANSCRIBED_GAP_SEC && rawGap <= MAX_UNTRANSCRIBED_GAP_SEC) {
      const startSec = curr.endSec + EDGE_INSET_SEC;
      const endSec = next.startSec - EDGE_INSET_SEC;
      if (endSec - startSec >= MIN_VOICED_HESITATION_SEC) {
        gaps.push({ startSec, endSec });
      }
    }
  }

  const lastWord = words[words.length - 1];
  if (lastWord && dsp.durationSec - lastWord.endSec >= MIN_UNTRANSCRIBED_GAP_SEC) {
    const startSec = lastWord.endSec + EDGE_INSET_SEC;
    const endSec = Math.min(dsp.durationSec, lastWord.endSec + EDGE_SCAN_WINDOW_SEC);
    if (endSec - startSec >= MIN_VOICED_HESITATION_SEC) {
      gaps.push({ startSec, endSec });
    }
  }

  const hesitations: AcousticHesitation[] = [];

  for (const gap of gaps) {
    const qualifyingFrames: PitchPoint[] = [];
    for (const pt of dsp.pitchTrack) {
      if (pt.timeSec < gap.startSec || pt.timeSec > gap.endSec) continue;
      if (pt.hz === null || pt.semitone === null) continue;
      if (pt.clarity < MIN_HESITATION_CLARITY) continue;

      const rmsFrame = getLocalRmsAt(dsp.rmsFrames, pt.timeSec);
      if (!rmsFrame || Math.abs(rmsFrame.timeSec - pt.timeSec) > 0.04) continue;
      if (rmsFrame.rms < elevatedRmsThreshold) continue;

      qualifyingFrames.push(pt);
    }

    if (qualifyingFrames.length < 3) continue;

    // Split into contiguous voiced runs (allowing standard 50ms pitch hops).
    const runs: PitchPoint[][] = [];
    let currentRun: PitchPoint[] = [];
    for (const pt of qualifyingFrames) {
      const prev = currentRun[currentRun.length - 1];
      if (!prev || pt.timeSec - prev.timeSec <= PITCH_HOP_SEC * 1.6) {
        currentRun.push(pt);
      } else {
        if (currentRun.length >= 3) runs.push(currentRun);
        currentRun = [pt];
      }
    }
    if (currentRun.length >= 3) runs.push(currentRun);

    // Take the strongest flat-pitch sustained run inside this gap (max 1 per gap).
    let bestInGap: AcousticHesitation | null = null;
    for (const run of runs) {
      const firstPt = run[0];
      const lastPt = run[run.length - 1];
      if (!firstPt || !lastPt) continue;

      const segStart = Math.max(gap.startSec, firstPt.timeSec - PITCH_HOP_SEC * 0.5);
      const segEnd = Math.min(gap.endSec, lastPt.timeSec + PITCH_HOP_SEC * 0.5);
      const durationSec = segEnd - segStart;
      if (durationSec < MIN_VOICED_HESITATION_SEC || durationSec > MAX_UNTRANSCRIBED_GAP_SEC) {
        continue;
      }

      const semitones = run
        .map((p) => p.semitone)
        .filter((v): v is number => v !== null && Number.isFinite(v));
      const hzs = run
        .map((p) => p.hz)
        .filter((v): v is number => v !== null && Number.isFinite(v))
        .sort((a, b) => a - b);

      if (semitones.length < 3 || hzs.length < 3) continue;

      const pitchStdSt = standardDeviation(semitones);
      if (pitchStdSt >= MAX_HESITATION_PITCH_STD_ST) continue;

      const medianHz = Math.round(percentile(hzs, 0.5));
      const meanClarity = run.reduce((acc, p) => acc + p.clarity, 0) / run.length;

      const candidate: AcousticHesitation = {
        id: `hesitation-${hesitations.length + 1}`,
        startSec: Number(segStart.toFixed(2)),
        endSec: Number(segEnd.toFixed(2)),
        durationSec: Number(durationSec.toFixed(2)),
        medianHz,
        clarity: Number(meanClarity.toFixed(2)),
        pitchStdSt: Number(pitchStdSt.toFixed(2)),
        reason: `Un-transcribed voiced gap (${durationSec.toFixed(2)}s · ${medianHz} Hz · ±${pitchStdSt.toFixed(1)} st flat F0)`,
      };

      if (!bestInGap || candidate.durationSec > bestInGap.durationSec) {
        bestInGap = candidate;
      }
    }

    if (bestInGap) {
      hesitations.push({
        ...bestInGap,
        id: `hesitation-${hesitations.length + 1}`,
      });
    }
  }

  return hesitations;
}

function buildExcerpt(
  words: readonly TranscriptWord[],
  startSec: number,
  endSec: number,
  maxWords: number = 6,
): string {
  const inside = words.filter((w) => {
    const mid = (w.startSec + w.endSec) * 0.5;
    return mid >= startSec - 0.1 && mid <= endSec + 0.1;
  });
  if (inside.length === 0) return '';
  const slice = inside.slice(0, maxWords).map((w) => w.text);
  return slice.join(' ') + (inside.length > maxWords ? '…' : '');
}

function findRushedMonotoneMoment(params: {
  readonly words: readonly TranscriptWord[];
  readonly paceBuckets: readonly PaceBucket[];
  readonly pitchTrack: readonly PitchPoint[];
}): ProsodyCoachingMoment | null {
  const { words, paceBuckets, pitchTrack } = params;
  if (paceBuckets.length === 0 || pitchTrack.length === 0) return null;

  // Group contiguous pace buckets with WPM >= 180.
  const runs: PaceBucket[][] = [];
  let current: PaceBucket[] = [];
  for (const bucket of paceBuckets) {
    if (bucket.wpm >= RUSH_MONOTONE_MIN_WPM) {
      current.push(bucket);
    } else if (current.length > 0) {
      runs.push(current);
      current = [];
    }
  }
  if (current.length > 0) runs.push(current);

  let best: {
    startSec: number;
    endSec: number;
    avgWpm: number;
    spreadSt: number;
    severity: number;
  } | null = null;

  const evaluateWindow = (startSec: number, endSec: number, windowBuckets: readonly PaceBucket[]) => {
    const dur = endSec - startSec;
    if (dur < RUSH_MONOTONE_MIN_SPAN_SEC || windowBuckets.length === 0) return;

    const avgWpm = Math.round(
      windowBuckets.reduce((sum, b) => sum + b.wpm, 0) / windowBuckets.length,
    );
    if (avgWpm < RUSH_MONOTONE_MIN_WPM) return;

    const pitchSlice = pitchTrack.filter(
      (pt) => pt.timeSec >= startSec && pt.timeSec <= endSec && pt.semitone !== null,
    );
    const spreadSt = computeSpreadSemitones(pitchSlice);
    if (spreadSt === null || spreadSt >= RUSH_MONOTONE_MAX_SPREAD_ST) return;

    const severity = Math.min(
      100,
      62 + (avgWpm - RUSH_MONOTONE_MIN_WPM) * 0.4 + (RUSH_MONOTONE_MAX_SPREAD_ST - spreadSt) * 12,
    );
    if (!best || severity > best.severity) {
      best = { startSec, endSec, avgWpm, spreadSt, severity };
    }
  };

  for (const run of runs) {
    const runStart = run[0]?.startSec ?? 0;
    const runEnd = run[run.length - 1]?.endSec ?? 0;
    const runDur = runEnd - runStart;
    if (runDur < RUSH_MONOTONE_MIN_SPAN_SEC) continue;

    if (runDur <= 5.0) {
      evaluateWindow(runStart, runEnd, run);
    } else {
      // Pinpoint the sharpest ~3.5s monotone sprint slice inside long rushed stretches.
      for (let i = 0; i < run.length; i++) {
        const wStart = run[i]?.startSec ?? runStart;
        const targetEnd = wStart + RUSH_MONOTONE_SLICE_SEC;
        const sub = run.filter((b) => b.startSec >= wStart && b.endSec <= targetEnd + 0.01);
        const subEnd = sub[sub.length - 1]?.endSec ?? wStart;
        if (subEnd - wStart >= RUSH_MONOTONE_MIN_SPAN_SEC) {
          evaluateWindow(wStart, subEnd, sub);
        }
      }
      // Fallback to full run if sliding sub-windows had too few voiced frames.
      if (!best) {
        evaluateWindow(runStart, runEnd, run);
      }
    }
  }

  if (!best) return null;
  const winner: {
    startSec: number;
    endSec: number;
    avgWpm: number;
    spreadSt: number;
    severity: number;
  } = best;
  const excerpt = buildExcerpt(words, winner.startSec, winner.endSec, 6);

  return {
    id: 'coach-rushed-monotone',
    kind: 'rushed-monotone',
    label: 'Rushed monotone burst',
    startSec: Number(winner.startSec.toFixed(2)),
    endSec: Number(winner.endSec.toFixed(2)),
    summary: `Rushed monotone burst (${winner.avgWpm} WPM · ${winner.spreadSt.toFixed(1)} st spread)`,
    detail: excerpt
      ? `“${excerpt}” — slow to 0.75x and lift key syllables.`
      : 'Pace spikes past 180 WPM while pitch flattens — rehearse slower with vocal lift.',
    auditionRate: 0.75,
    actionLabel: 'Audition 0.75x',
    severity: winner.severity,
  };
}

function estimateLinearRiseSemitones(points: readonly PitchPoint[]): number | null {
  const valid = points.filter(
    (pt): pt is PitchPoint & { readonly semitone: number } =>
      pt.semitone !== null && Number.isFinite(pt.semitone) && pt.clarity >= 0.55,
  );
  if (valid.length < 3) return null;

  const firstTime = valid[0]?.timeSec ?? 0;
  const lastTime = valid[valid.length - 1]?.timeSec ?? 0;
  const span = lastTime - firstTime;
  if (span < 0.09) return null;

  let meanT = 0;
  let meanS = 0;
  for (const pt of valid) {
    meanT += pt.timeSec;
    meanS += pt.semitone;
  }
  meanT /= valid.length;
  meanS /= valid.length;

  let num = 0;
  let den = 0;
  for (const pt of valid) {
    const dt = pt.timeSec - meanT;
    num += dt * (pt.semitone - meanS);
    den += dt * dt;
  }
  if (den <= 1e-6) return null;

  const slope = num / den;
  return slope * span;
}

function findStatementUptalkMoment(params: {
  readonly words: readonly TranscriptWord[];
  readonly pitchTrack: readonly PitchPoint[];
}): ProsodyCoachingMoment | null {
  const { words, pitchTrack } = params;
  if (words.length < UPTALK_MIN_SENTENCE_WORDS || pitchTrack.length === 0) return null;

  // Segment words into sentence utterances by terminal punctuation or >=0.65s pause boundary.
  const sentences: TranscriptWord[][] = [];
  let buf: TranscriptWord[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!w) continue;
    buf.push(w);
    const next = words[i + 1];
    const hasTerminal = /[.!?]$/.test(w.text);
    const hasBreak = next !== undefined && next.startSec - w.endSec >= 0.65;
    if (hasTerminal || hasBreak || !next) {
      sentences.push(buf);
      buf = [];
    }
  }
  if (buf.length > 0) sentences.push(buf);

  let best: {
    startSec: number;
    endSec: number;
    riseSt: number;
    tailExcerpt: string;
    severity: number;
  } | null = null;

  for (const sentence of sentences) {
    if (sentence.length < UPTALK_MIN_SENTENCE_WORDS) continue;
    const lastWord = sentence[sentence.length - 1];
    const firstWord = sentence[0];
    if (!lastWord || !firstWord) continue;

    // Exclude questions explicitly.
    if (/\?$/.test(lastWord.text)) continue;

    const tailEnd = lastWord.endSec + 0.015;
    const tailStart = Math.max(firstWord.startSec, lastWord.endSec - UPTALK_TAIL_WINDOW_SEC);
    const tailPoints = pitchTrack.filter(
      (pt) => pt.timeSec >= tailStart && pt.timeSec <= tailEnd,
    );

    const riseSt = estimateLinearRiseSemitones(tailPoints);
    if (riseSt === null || riseSt < UPTALK_MIN_RISE_ST || riseSt > UPTALK_MAX_RISE_ST) {
      continue;
    }

    const tailWords = sentence.slice(-4).map((w) => w.text).join(' ');
    const playStart = Math.max(firstWord.startSec, lastWord.endSec - 2.0);
    const severity = Math.min(95, 58 + (riseSt - UPTALK_MIN_RISE_ST) * 9);

    if (!best || riseSt > best.riseSt) {
      best = {
        startSec: playStart,
        endSec: lastWord.endSec,
        riseSt,
        tailExcerpt: tailWords,
        severity,
      };
    }
  }

  if (!best) return null;

  return {
    id: 'coach-statement-uptalk',
    kind: 'statement-uptalk',
    label: 'Statement uptalk ↗',
    startSec: Number(best.startSec.toFixed(2)),
    endSec: Number(best.endSec.toFixed(2)),
    summary: `Statement uptalk ↗ (+${best.riseSt.toFixed(1)} st tail rise)`,
    detail: `“…${best.tailExcerpt}” ends with upward question pitch — land the final beat downward.`,
    auditionRate: 1,
    actionLabel: 'Play',
    severity: best.severity,
  };
}

function findHesitationAndStallMoments(params: {
  readonly dsp: DspAnalysis;
  readonly fillers: readonly FillerEvent[];
  readonly acousticHesitations: readonly AcousticHesitation[];
}): readonly ProsodyCoachingMoment[] {
  const { dsp, fillers, acousticHesitations } = params;
  const candidates: ProsodyCoachingMoment[] = [];

  // 1. Longest dead-air stall (>2.0s)
  const stalls = dsp.pauses.filter((p) => p.kind === 'stall');
  if (stalls.length > 0) {
    const longest = stalls.reduce((a, b) => (b.durationSec > a.durationSec ? b : a));
    candidates.push({
      id: 'coach-dead-air-stall',
      kind: 'hesitation-cluster',
      label: 'Dead-air stall',
      startSec: Number(Math.max(0, longest.startSec - 0.8).toFixed(2)),
      endSec: Number(longest.endSec.toFixed(2)),
      summary: `Dead-air stall (${longest.durationSec.toFixed(1)}s silence gap)`,
      detail: 'Exceeds the 2.0s momentum threshold — tighten into an intentional 0.8s breath.',
      auditionRate: 1,
      actionLabel: 'Play',
      severity: Math.min(98, 72 + longest.durationSec * 6),
    });
  }

  // 2. Densest lexical filler burst (>= 2 fillers within a 6s window)
  if (fillers.length >= 2) {
    let bestCluster: {
      startSec: number;
      endSec: number;
      items: readonly FillerEvent[];
    } | null = null;

    for (let i = 0; i < fillers.length; i++) {
      const anchor = fillers[i];
      if (!anchor) continue;
      const inWindow = fillers.filter(
        (f) => f.startSec >= anchor.startSec && f.startSec <= anchor.startSec + 6.0,
      );
      if (inWindow.length >= 2) {
        const last = inWindow[inWindow.length - 1];
        if (!last) continue;
        if (!bestCluster || inWindow.length > bestCluster.items.length) {
          bestCluster = {
            startSec: anchor.startSec,
            endSec: last.endSec,
            items: inWindow,
          };
        }
      }
    }

    if (bestCluster) {
      const span = Math.max(0.5, bestCluster.endSec - bestCluster.startSec);
      const uniquePhrases = [
        ...new Set(bestCluster.items.map((f) => f.phrase.trim().toLowerCase().replaceAll(/\s+/g, ' '))),
      ];
      const preview = uniquePhrases.slice(0, 3).map((p) => `“${p}”`).join(', ');
      candidates.push({
        id: 'coach-filler-cluster',
        kind: 'hesitation-cluster',
        label: 'Filler cluster',
        startSec: Number(Math.max(0, bestCluster.startSec - 0.6).toFixed(2)),
        endSec: Number(bestCluster.endSec.toFixed(2)),
        summary: `Filler cluster (${bestCluster.items.length} crutches in ${span.toFixed(1)}s)`,
        detail: `${preview} stacked together — pause silently for 0.8s instead.`,
        auditionRate: 1,
        actionLabel: 'Play',
        severity: Math.min(96, 60 + bestCluster.items.length * 8),
      });
    }
  }

  // 3. Strongest un-transcribed acoustic hesitation caught by cross-modal fusion
  if (acousticHesitations.length > 0) {
    const longestH = acousticHesitations.reduce((a, b) =>
      b.durationSec > a.durationSec ? b : a,
    );
    candidates.push({
      id: 'coach-acoustic-hesitation',
      kind: 'hesitation-cluster',
      label: 'Hidden hesitation',
      startSec: Number(Math.max(0, longestH.startSec - 0.8).toFixed(2)),
      endSec: Number(longestH.endSec.toFixed(2)),
      summary: `Un-transcribed hesitation (${longestH.durationSec.toFixed(2)}s · ${longestH.medianHz} Hz)`,
      detail: 'Whisper smoothed this flat-pitch voiced pause out of text — caught by YIN acoustics.',
      auditionRate: 1,
      actionLabel: 'Play',
      severity: Math.min(94, 68 + longestH.durationSec * 25),
    });
  }

  return candidates.sort((a, b) => b.severity - a.severity);
}

/**
 * Word-Aligned Prosody Coach:
 * Fuses Whisper word timestamps with 50ms YIN F0 contour and rolling WPM buckets
 * to surface up to 3 high-impact, clickable cross-modal coaching moments.
 */
export function detectProsodyCoachingMoments(params: {
  readonly words: readonly TranscriptWord[];
  readonly fillers: readonly FillerEvent[];
  readonly paceBuckets: readonly PaceBucket[];
  readonly dsp: DspAnalysis;
  readonly acousticHesitations: readonly AcousticHesitation[];
}): readonly ProsodyCoachingMoment[] {
  const { words, fillers, paceBuckets, dsp, acousticHesitations } = params;
  if (words.length === 0 || dsp.durationSec <= 0) return [];

  const pool: ProsodyCoachingMoment[] = [];

  const rushedMonotone = findRushedMonotoneMoment({
    words,
    paceBuckets,
    pitchTrack: dsp.pitchTrack,
  });
  if (rushedMonotone) pool.push(rushedMonotone);

  const uptalk = findStatementUptalkMoment({
    words,
    pitchTrack: dsp.pitchTrack,
  });
  if (uptalk) pool.push(uptalk);

  const hesitationsAndStalls = findHesitationAndStallMoments({
    dsp,
    fillers,
    acousticHesitations,
  });
  pool.push(...hesitationsAndStalls);

  // Deduplicate overlapping windows while keeping the highest-severity signal, max 3 moments.
  const ranked = pool.sort((a, b) => b.severity - a.severity);
  const selected: ProsodyCoachingMoment[] = [];
  for (const moment of ranked) {
    if (selected.length >= 3) break;
    const overlapsExisting = selected.some(
      (existing) => Math.abs(existing.startSec - moment.startSec) < 1.5,
    );
    if (!overlapsExisting) {
      selected.push(moment);
    }
  }

  return selected.sort((a, b) => a.startSec - b.startSec);
}

export function analyzeCrossModalFusion(params: {
  readonly words: readonly TranscriptWord[];
  readonly fillers: readonly FillerEvent[];
  readonly paceBuckets: readonly PaceBucket[];
  readonly dsp: DspAnalysis;
}): CrossModalFusion {
  const acousticHesitations = detectAcousticHesitations({
    words: params.words,
    dsp: params.dsp,
  });
  const coachingMoments = detectProsodyCoachingMoments({
    words: params.words,
    fillers: params.fillers,
    paceBuckets: params.paceBuckets,
    dsp: params.dsp,
    acousticHesitations,
  });
  return {
    acousticHesitations,
    coachingMoments,
  };
}
