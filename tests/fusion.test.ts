import { describe, expect, it } from 'vitest';
import {
  analyzeCrossModalFusion,
  detectAcousticHesitations,
  detectProsodyCoachingMoments,
} from '../src/lib/analysis/fusion';
import type {
  DspAnalysis,
  FillerEvent,
  PaceBucket,
  PitchPoint,
  RmsFrame,
  TranscriptWord,
} from '../src/types';

function makeRmsFrames(
  durationSec: number,
  fn: (t: number) => { rms: number; isSpeech: boolean },
): RmsFrame[] {
  const frames: RmsFrame[] = [];
  for (let t = 0.025; t < durationSec; t += 0.025) {
    const { rms, isSpeech } = fn(t);
    frames.push({
      timeSec: Number(t.toFixed(3)),
      rms,
      db: 20 * Math.log10(Math.max(1e-5, rms)),
      isSpeech,
    });
  }
  return frames;
}

function makePitchTrack(
  durationSec: number,
  fn: (t: number) => { hz: number | null; semitone: number | null; clarity: number },
): PitchPoint[] {
  const pts: PitchPoint[] = [];
  for (let t = 0.025; t < durationSec; t += 0.05) {
    const { hz, semitone, clarity } = fn(t);
    pts.push({
      timeSec: Number(t.toFixed(3)),
      hz,
      semitone,
      clarity,
    });
  }
  return pts;
}

function makeBaseDsp(overrides: Partial<DspAnalysis> = {}): DspAnalysis {
  return {
    durationSec: 12,
    sampleRate: 16000,
    peaks: new Float32Array(280),
    rmsFrames: [],
    pauses: [],
    stallCount: 0,
    deliberatePauseCount: 0,
    pitchTrack: [],
    pitchStats: {
      medianHz: 150,
      minHz: 115,
      maxHz: 210,
      p10Hz: 125,
      p90Hz: 190,
      rangeSemitones: 7.2,
      voicedRatio: 0.72,
      monotoneWarning: false,
      octaveJumpCount: 0,
    },
    snrDb: 34,
    clippingRatio: 0,
    speechSec: 9.5,
    pauseRatio: 0.12,
    ...overrides,
  };
}

function makeWord(
  index: number,
  text: string,
  startSec: number,
  endSec: number,
  extra: Partial<TranscriptWord> = {},
): TranscriptWord {
  return {
    index,
    text,
    normalized: text.toLowerCase().replaceAll(/[^a-z0-9]/g, ''),
    startSec,
    endSec,
    isFiller: false,
    fillerId: null,
    paceZone: 'ideal',
    ...extra,
  };
}

describe('Cross-modal acoustic-lexical fusion', () => {
  it('catches sustained flat-pitch un-transcribed vocal hesitations in Whisper gaps', () => {
    // Whisper emitted words at 0.2-1.0s and 2.1-3.2s, dropping a soft "ummm" from 1.25s to 1.65s.
    const words: TranscriptWord[] = [
      makeWord(0, 'Our', 0.2, 0.5),
      makeWord(1, 'architecture', 0.55, 1.0),
      // Gap 1.0s -> 2.1s contains sustained flat-pitch voiced hesitation at 1.25s..1.65s
      makeWord(2, 'runs', 2.1, 2.45),
      makeWord(3, 'locally.', 2.5, 3.1),
    ];

    const rmsFrames = makeRmsFrames(4.0, (t) => {
      const inWord = (t >= 0.2 && t <= 1.0) || (t >= 2.1 && t <= 3.1);
      const inHesitation = t >= 1.22 && t <= 1.66;
      if (inWord) return { rms: 0.16, isSpeech: true };
      if (inHesitation) return { rms: 0.085, isSpeech: true };
      return { rms: 0.004, isSpeech: false };
    });

    const pitchTrack = makePitchTrack(4.0, (t) => {
      if (t >= 1.25 && t <= 1.65) {
        // Classic sustained "ummm" signature: steady ~125 Hz, high clarity, tiny +/- 0.2 st wobble
        const semitone = -2.0 + Math.sin(t * 4) * 0.2;
        return { hz: 125 + Math.sin(t * 4) * 1.2, semitone, clarity: 0.86 };
      }
      if ((t >= 0.2 && t <= 1.0) || (t >= 2.1 && t <= 3.1)) {
        return { hz: 155, semitone: 0.4, clarity: 0.8 };
      }
      return { hz: null, semitone: null, clarity: 0 };
    });

    const dsp = makeBaseDsp({ durationSec: 4.0, rmsFrames, pitchTrack });
    const hesitations = detectAcousticHesitations({ words, dsp });

    expect(hesitations).toHaveLength(1);
    expect(hesitations[0]?.startSec).toBeGreaterThanOrEqual(1.15);
    expect(hesitations[0]?.endSec).toBeLessThanOrEqual(1.75);
    expect(hesitations[0]?.durationSec).toBeGreaterThanOrEqual(0.35);
    expect(hesitations[0]?.medianHz).toBeGreaterThanOrEqual(120);
    expect(hesitations[0]?.medianHz).toBeLessThanOrEqual(130);
    expect(hesitations[0]?.clarity).toBeGreaterThanOrEqual(0.8);
    expect(hesitations[0]?.pitchStdSt).toBeLessThan(1.4);
  });

  it('rejects silent pauses and noisy/erratic un-transcribed intervals without false positives', () => {
    const words: TranscriptWord[] = [
      makeWord(0, 'First', 0.2, 0.6),
      // Gap 0.6 -> 1.5: clean silence
      makeWord(1, 'clause', 1.5, 1.9),
      // Gap 1.9 -> 2.8: noisy gap with low YIN clarity and chaotic pitch jumps
      makeWord(2, 'second', 2.8, 3.2),
      // Gap 3.2 -> 4.0: voiced burst with wild melodic pitch swing (std > 1.4 st)
      makeWord(3, 'clause.', 4.0, 4.4),
    ];

    const rmsFrames = makeRmsFrames(5.0, (t) => {
      if ((t >= 0.2 && t <= 0.6) || (t >= 1.5 && t <= 1.9) || (t >= 2.8 && t <= 3.2) || (t >= 4.0 && t <= 4.4)) {
        return { rms: 0.16, isSpeech: true };
      }
      if (t >= 2.0 && t <= 2.65) {
        return { rms: 0.06, isSpeech: true }; // cafe noise bump
      }
      if (t >= 3.3 && t <= 3.85) {
        return { rms: 0.08, isSpeech: true }; // wide melodic contour
      }
      return { rms: 0.003, isSpeech: false };
    });

    const pitchTrack = makePitchTrack(5.0, (t) => {
      if (t >= 2.0 && t <= 2.65) {
        // Low clarity noise -> must be rejected
        return { hz: 140, semitone: -1.0, clarity: 0.41 };
      }
      if (t >= 3.3 && t <= 3.85) {
        // High clarity but wildly swinging +/- 4 semitones -> not a flat hesitation
        const swing = ((Math.round(t * 20) % 2 === 0 ? 1 : -1) * 3.5);
        return { hz: 150 * Math.pow(2, swing / 12), semitone: swing, clarity: 0.88 };
      }
      return { hz: null, semitone: null, clarity: 0 };
    });

    const dsp = makeBaseDsp({ durationSec: 5.0, rmsFrames, pitchTrack });
    const hesitations = detectAcousticHesitations({ words, dsp });
    expect(hesitations).toHaveLength(0);
  });

  it('detects rushed monotone bursts with 0.75x audition speed and ignores expressive fast runs', () => {
    const paceBuckets: PaceBucket[] = Array.from({ length: 16 }, (_, idx) => {
      const startSec = idx * 0.5;
      const isBurst = startSec >= 1.5 && startSec < 4.5;
      return {
        startSec,
        endSec: startSec + 0.5,
        wpm: isBurst ? 228 : 142,
        zone: isBurst ? 'rush' : 'ideal',
      };
    });

    const words: TranscriptWord[] = [
      makeWord(0, 'Our', 1.6, 1.85, { paceZone: 'rush' }),
      makeWord(1, 'engine', 1.88, 2.1, { paceZone: 'rush' }),
      makeWord(2, 'runs', 2.12, 2.32, { paceZone: 'rush' }),
      makeWord(3, 'Whisper', 2.35, 2.6, { paceZone: 'rush' }),
      makeWord(4, 'locally', 2.62, 2.9, { paceZone: 'rush' }),
      makeWord(5, 'fast.', 2.95, 3.25, { paceZone: 'rush' }),
    ];

    const flatPitch = makePitchTrack(8.0, (t) => ({
      hz: 170 + Math.sin(t * 3) * 3,
      semitone: Math.sin(t * 3) * 0.6, // ~1.2 st spread (< 2.8 st)
      clarity: 0.85,
    }));

    const moments = detectProsodyCoachingMoments({
      words,
      fillers: [],
      paceBuckets,
      dsp: makeBaseDsp({ durationSec: 8.0, pitchTrack: flatPitch }),
      acousticHesitations: [],
    });

    const rushedMoment = moments.find((m) => m.kind === 'rushed-monotone');
    expect(rushedMoment).toBeDefined();
    expect(rushedMoment?.auditionRate).toBe(0.75);
    expect(rushedMoment?.actionLabel).toBe('Audition 0.75x');
    expect(rushedMoment?.summary).toContain('228 WPM');

    // Now test same fast buckets with rich expressive 7-semitone inflection -> should NOT flag monotone
    const expressivePitch = makePitchTrack(8.0, (t) => {
      const st = Math.sin(t * 3) * 4.5; // ~9 st spread
      return {
        hz: 170 * Math.pow(2, st / 12),
        semitone: st,
        clarity: 0.85,
      };
    });

    const expressiveMoments = detectProsodyCoachingMoments({
      words,
      fillers: [],
      paceBuckets,
      dsp: makeBaseDsp({ durationSec: 8.0, pitchTrack: expressivePitch }),
      acousticHesitations: [],
    });
    expect(expressiveMoments.some((m) => m.kind === 'rushed-monotone')).toBe(false);
  });

  it('detects declarative statement-end uptalk while skipping actual questions', () => {
    const words: TranscriptWord[] = [
      // Statement 1 (ends at 2.2s) with clear +3.6 st rising pitch in last 350ms
      makeWord(0, 'Our', 0.3, 0.55),
      makeWord(1, 'local', 0.6, 0.9),
      makeWord(2, 'cache', 0.95, 1.3),
      makeWord(3, 'cuts', 1.35, 1.7),
      makeWord(4, 'latency.', 1.75, 2.2),
      // Question 2 (ends at 4.8s with '?') with rising pitch -> must be skipped
      makeWord(5, 'Does', 3.0, 3.3),
      makeWord(6, 'that', 3.35, 3.6),
      makeWord(7, 'sound', 3.65, 4.0),
      makeWord(8, 'clear?', 4.05, 4.5),
    ];

    const pitchTrack = makePitchTrack(5.0, (t) => {
      // Rising tail on statement 1: 1.85s..2.20s rises linearly from -1.0 st to +2.8 st (+3.8 st)
      if (t >= 1.85 && t <= 2.22) {
        const frac = (t - 1.85) / 0.35;
        const st = -1.0 + frac * 3.8;
        return { hz: 150 * Math.pow(2, st / 12), semitone: st, clarity: 0.88 };
      }
      // Rising tail on question 2: 4.15s..4.50s rises +4.2 st
      if (t >= 4.15 && t <= 4.52) {
        const frac = (t - 4.15) / 0.35;
        const st = -1.0 + frac * 4.2;
        return { hz: 150 * Math.pow(2, st / 12), semitone: st, clarity: 0.88 };
      }
      if ((t >= 0.3 && t < 1.85) || (t >= 3.0 && t < 4.15)) {
        return { hz: 150, semitone: 0, clarity: 0.82 };
      }
      return { hz: null, semitone: null, clarity: 0 };
    });

    const moments = detectProsodyCoachingMoments({
      words,
      fillers: [],
      paceBuckets: [],
      dsp: makeBaseDsp({ durationSec: 5.0, pitchTrack }),
      acousticHesitations: [],
    });

    const uptalk = moments.find((m) => m.kind === 'statement-uptalk');
    expect(uptalk).toBeDefined();
    expect(uptalk?.auditionRate).toBe(1);
    expect(uptalk?.endSec).toBeCloseTo(2.2, 1);
    expect(uptalk?.detail).toContain('latency.');
    expect(uptalk?.detail).not.toContain('clear?');
  });

  it('caps coaching moments at 3 non-overlapping items ordered chronologically', () => {
    const words: TranscriptWord[] = [
      makeWord(0, 'So', 0.2, 0.4),
      makeWord(1, 'um', 0.45, 0.65, { isFiller: true, fillerId: 'f1' }),
      makeWord(2, 'basically', 0.7, 1.1, { isFiller: true, fillerId: 'f2' }),
      makeWord(3, 'like', 1.15, 1.4, { isFiller: true, fillerId: 'f3' }),
      makeWord(4, 'it', 1.45, 1.65),
      makeWord(5, 'works.', 1.7, 2.1),
      makeWord(6, 'Next', 5.2, 5.5, { paceZone: 'rush' }),
      makeWord(7, 'slide', 5.55, 5.8, { paceZone: 'rush' }),
      makeWord(8, 'shows', 5.85, 6.1, { paceZone: 'rush' }),
      makeWord(9, 'fast', 6.15, 6.4, { paceZone: 'rush' }),
      makeWord(10, 'monotone', 6.45, 6.8, { paceZone: 'rush' }),
      makeWord(11, 'delivery.', 6.85, 7.25, { paceZone: 'rush' }),
    ];

    const fillers: FillerEvent[] = [
      { id: 'f1', phrase: 'um', startSec: 0.45, endSec: 0.65, wordIndices: [1] },
      { id: 'f2', phrase: 'basically', startSec: 0.7, endSec: 1.1, wordIndices: [2] },
      { id: 'f3', phrase: 'like', startSec: 1.15, endSec: 1.4, wordIndices: [3] },
    ];

    const paceBuckets: PaceBucket[] = Array.from({ length: 16 }, (_, idx) => {
      const startSec = idx * 0.5;
      const rush = startSec >= 5.0 && startSec < 7.5;
      return {
        startSec,
        endSec: startSec + 0.5,
        wpm: rush ? 215 : 135,
        zone: rush ? 'rush' : 'ideal',
      };
    });

    const pitchTrack = makePitchTrack(8.0, (t) => {
      if (t >= 1.75 && t <= 2.12) {
        const st = -1.2 + ((t - 1.75) / 0.35) * 3.5;
        return { hz: 150 * Math.pow(2, st / 12), semitone: st, clarity: 0.88 };
      }
      return { hz: 150, semitone: 0.1, clarity: 0.85 };
    });

    const dsp = makeBaseDsp({
      durationSec: 8.0,
      pauses: [{ startSec: 2.3, endSec: 5.0, durationSec: 2.7, kind: 'stall' }],
      stallCount: 1,
      pitchTrack,
      rmsFrames: makeRmsFrames(8.0, () => ({ rms: 0.1, isSpeech: true })),
    });

    const fusion = analyzeCrossModalFusion({
      words,
      fillers,
      paceBuckets,
      dsp,
    });

    expect(fusion.coachingMoments.length).toBeLessThanOrEqual(3);
    expect(fusion.coachingMoments.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < fusion.coachingMoments.length; i++) {
      expect(fusion.coachingMoments[i]!.startSec).toBeGreaterThanOrEqual(
        fusion.coachingMoments[i - 1]!.startSec,
      );
    }
  });
});
