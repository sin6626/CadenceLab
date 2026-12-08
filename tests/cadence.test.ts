import { describe, expect, it } from 'vitest';
import {
  analyzeCadence,
  computeRollingPace,
  computeTakeDelta,
  computeWer,
  createTakeSnapshot,
  detectFillers,
  formatFillerJumpLabel,
  formatFillerLabel,
  generateTightenedScript,
  sanitizeWhisperChunks,
} from '../src/lib/analysis/cadence';
import type { DspAnalysis, RawWhisperChunk } from '../src/types';

function makeMockDsp(overrides: Partial<DspAnalysis> = {}): DspAnalysis {
  return {
    durationSec: 20,
    sampleRate: 16000,
    peaks: new Float32Array(280),
    rmsFrames: [],
    pauses: [],
    stallCount: 0,
    deliberatePauseCount: 2,
    pitchTrack: [],
    pitchStats: {
      medianHz: 165,
      minHz: 110,
      maxHz: 250,
      p10Hz: 130,
      p90Hz: 215,
      rangeSemitones: 8.7,
      voicedRatio: 0.7,
      monotoneWarning: false,
      octaveJumpCount: 0,
    },
    snrDb: 28,
    clippingRatio: 0,
    speechSec: 17,
    pauseRatio: 0.14,
    ...overrides,
  };
}

describe('Cadence analysis engine', () => {
  it('sanitizes null end timestamps, multi-word chunks, and out-of-range timestamps', () => {
    const raw: RawWhisperChunk[] = [
      { text: '  Hello world ', timestamp: [0.2, 1.0] },
      { text: 'this', timestamp: [1.1, null] },
      { text: 'works', timestamp: [0.9, 1.9] }, // slightly reversed start should clamp monotonically
      { text: 'tail', timestamp: [19.8, 25.0] }, // exceeds durationSec=20
    ];

    const cleaned = sanitizeWhisperChunks(raw, 20);
    expect(cleaned).toHaveLength(5);
    expect(cleaned[0]?.text).toBe('Hello');
    expect(cleaned[1]?.text).toBe('world');
    expect(cleaned[1]?.startSec).toBeGreaterThan(cleaned[0]?.startSec ?? 0);
    expect(cleaned[2]?.endSec).toBeGreaterThan(cleaned[2]?.startSec ?? 0);
    expect(cleaned[3]?.startSec).toBeGreaterThanOrEqual(cleaned[2]?.endSec ?? 0);
    expect(cleaned[4]?.endSec).toBeLessThanOrEqual(20);
  });

  it('detects single and two-word fillers while avoiding false positives on verb "like"', () => {
    const raw: RawWhisperChunk[] = [
      { text: 'So,', timestamp: [0.1, 0.3] },
      { text: 'um,', timestamp: [0.35, 0.6] },
      { text: 'I', timestamp: [0.65, 0.75] },
      { text: 'would', timestamp: [0.8, 1.0] },
      { text: 'like', timestamp: [1.05, 1.25] }, // verb -> NOT a filler
      { text: 'to', timestamp: [1.3, 1.4] },
      { text: 'basically', timestamp: [1.5, 1.9] }, // filler
      { text: 'show', timestamp: [1.95, 2.2] },
      { text: 'how,', timestamp: [2.25, 2.45] },
      { text: 'like,', timestamp: [2.5, 2.75] }, // filler
      { text: 'you', timestamp: [2.8, 2.95] },
      { text: 'know,', timestamp: [3.0, 3.2] }, // two-word filler
      { text: 'it', timestamp: [3.3, 3.45] },
      { text: 'works.', timestamp: [3.5, 3.8] },
    ];

    const words = sanitizeWhisperChunks(raw, 5);
    const { fillers } = detectFillers(words);

    expect(fillers.map((f) => f.phrase)).toEqual(['um', 'basically', 'like', 'you know']);
  });

  it('formats multi-word filler jump labels with canonical spacing and handles glued Whisper tokens', () => {
    expect(formatFillerLabel('you know')).toBe('you know');
    expect(formatFillerLabel('youknow')).toBe('you know');
    expect(formatFillerLabel('sort  of')).toBe('sort of');
    expect(formatFillerLabel('sortof')).toBe('sort of');
    expect(formatFillerLabel('kindof')).toBe('kind of');
    expect(formatFillerJumpLabel('you know', 8.3)).toBe('you know @0:08.3');
    expect(formatFillerJumpLabel('youknow', 8.3)).toBe('you know @0:08.3');
    expect(formatFillerJumpLabel('sort of', 9.9)).toBe('sort of @0:09.9');

    const gluedChunks: RawWhisperChunk[] = [
      { text: 'Actually,', timestamp: [7.6, 8.0] },
      { text: 'youknow,', timestamp: [8.3, 8.7] },
      { text: 'sortof', timestamp: [9.9, 10.3] },
    ];
    const words = sanitizeWhisperChunks(gluedChunks, 12);
    const { fillers } = detectFillers(words);
    expect(fillers.map((f) => formatFillerJumpLabel(f.phrase, f.startSec))).toEqual([
      'actually @0:07.6',
      'you know @0:08.3',
      'sort of @0:09.9',
    ]);
  });

  it('computes rolling pace buckets and flags >190 WPM stretches as rush', () => {
    // 12 words squeezed into 3 seconds => 240 WPM -> rush
    const rapidWords = Array.from({ length: 12 }, (_, idx) => ({
      startSec: 2 + idx * 0.24,
      endSec: 2 + idx * 0.24 + 0.18,
    }));

    const buckets = computeRollingPace(rapidWords, 8, 3.0, 0.5);
    const peak = buckets.reduce((max, b) => Math.max(max, b.wpm), 0);
    expect(peak).toBeGreaterThanOrEqual(200);
    expect(buckets.some((b) => b.zone === 'rush')).toBe(true);
  });

  it('produces tightened delivery script by removing fillers, stray commas, and phantom breaks', () => {
    const raw: RawWhisperChunk[] = [
      { text: 'Um', timestamp: [0.1, 0.3] },
      { text: 'we', timestamp: [0.4, 0.55] },
      { text: 'show', timestamp: [0.6, 0.8] },
      { text: 'how,', timestamp: [0.85, 1.0] },
      { text: 'basically,', timestamp: [1.05, 1.45] },
      { text: 'local', timestamp: [1.5, 1.7] },
      { text: 'start', timestamp: [1.75, 1.95] },
      { text: 'was', timestamp: [2.0, 2.15] },
      { text: 'sort', timestamp: [2.2, 2.6] },
      { text: 'of', timestamp: [2.65, 3.05] },
      { text: 'slow.', timestamp: [3.1, 3.4] },
      { text: 'You', timestamp: [4.4, 4.55] },
      { text: 'know,', timestamp: [4.6, 4.8] },
      { text: 'privacy', timestamp: [4.85, 5.1] },
      { text: 'matters.', timestamp: [5.15, 5.5] },
    ];

    const dsp = makeMockDsp({ durationSec: 6 });
    const cadence = analyzeCadence({
      transcriptText: raw.map((r) => r.text).join(' '),
      rawChunks: raw,
      dsp,
    });

    const rewritten = generateTightenedScript(cadence.words, dsp.pauses);
    expect(rewritten.removedFillers).toBe(4); // um, basically, sort of, you know (4 filler phrases)
    expect(rewritten.script).toContain('[PAUSE 0.8s]');
    expect(rewritten.script).not.toContain(',.');
    expect(rewritten.script).toContain('We show how local start was slow.');
    expect(rewritten.script).toContain('Privacy matters.');
  });

  it('never creates short orphan beat cards when stripping filler clusters from thesis defense speech', () => {
    const tokens = [
      'So,', 'um,', 'for', 'my', 'thesis', 'defense,', 'I', 'basically', 'want', 'to', 'show',
      'how,', 'like,', 'our', 'local', 'cache', 'cuts', 'memory', 'overhead,', 'actually,',
      'you', 'know,', 'the', 'cold', 'start', 'was', 'sort', 'of', 'slow.',
      'Uh,', 'sorry,', 'let', 'me', 'find', 'that', 'slide.',
      'Basically,', 'like,', 'once', 'the', 'weights', 'stay', 'cached,', 'the', 'second', 'run',
      'finishes', 'fast,', 'you', 'know,', 'with', 'zero', 'server', 'upload.',
    ];

    const raw: RawWhisperChunk[] = tokens.map((text, idx) => ({
      text,
      // Simulate real 2.4s stall before "Uh," (idx 29)
      timestamp: [
        idx >= 29 ? 2.4 + idx * 0.35 : idx * 0.35,
        (idx >= 29 ? 2.4 + idx * 0.35 : idx * 0.35) + 0.28,
      ],
    }));

    const dsp = makeMockDsp({
      durationSec: 23,
      stallCount: 1,
      pauses: [{ startSec: 10.1, endSec: 12.5, durationSec: 2.4, kind: 'stall' }],
    });
    const cadence = analyzeCadence({
      transcriptText: tokens.join(' '),
      rawChunks: raw,
      dsp,
    });

    expect(cadence.tightened.beats).toEqual([
      'So for my thesis defense, I want to show how our local cache cuts memory overhead.',
      'The cold start was slow.',
      'Sorry, let me find that slide.',
      'Once the weights stay cached, the second run finishes fast with zero server upload.',
    ]);
    for (const beat of cadence.tightened.beats) {
      expect(beat.split(/\s+/).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('computes exact Word Error Rate and alignment diffs', () => {
    const exact = computeWer('Hello local Whisper!', 'hello local whisper');
    expect(exact.wer).toBe(0);
    expect(exact.accuracyPct).toBe(100);

    const drifted = computeWer(
      'um we benchmarked WebGPU quantization frames',
      'we benchmarked web gpu quantized frames extra',
    );
    // Reference: [um, we, benchmarked, webgpu, quantization, frames] (6 words)
    // Hypothesis: [we, benchmarked, web, gpu, quantized, frames, extra]
    // Expected: del 'um', sub 'webgpu'->'web', ins 'gpu', sub 'quantization'->'quantized', ins 'extra' => 5 edits / 6
    expect(drifted.referenceWordCount).toBe(6);
    expect(drifted.deletions + drifted.substitutions + drifted.insertions).toBe(5);
    expect(drifted.wer).toBeCloseTo(5 / 6, 4);
    expect(drifted.diffTokens.some((t) => t.op === 'del')).toBe(true);
    expect(drifted.diffTokens.some((t) => t.op === 'sub')).toBe(true);
  });

  it('computes A/B take comparison deltas accurately', () => {
    const rushedChunks: RawWhisperChunk[] = Array.from({ length: 72 }, (_, idx) => ({
      text: idx % 15 === 0 ? 'basically' : 'word',
      timestamp: [idx * 0.26, idx * 0.26 + 0.2],
    }));
    const balancedChunks: RawWhisperChunk[] = Array.from({ length: 48 }, (_, idx) => ({
      text: 'clear',
      timestamp: [idx * 0.4, idx * 0.4 + 0.3],
    }));

    const rushedDsp = makeMockDsp({ stallCount: 1, pauseRatio: 0.02 });
    const balancedDsp = makeMockDsp({ stallCount: 0, pauseRatio: 0.14 });

    const rushedCadence = analyzeCadence({
      transcriptText: rushedChunks.map((c) => c.text).join(' '),
      rawChunks: rushedChunks,
      dsp: rushedDsp,
    });
    const balancedCadence = analyzeCadence({
      transcriptText: balancedChunks.map((c) => c.text).join(' '),
      rawChunks: balancedChunks,
      dsp: balancedDsp,
    });

    expect(balancedCadence.score.total).toBeGreaterThan(rushedCadence.score.total + 20);

    const takeA = createTakeSnapshot({
      label: 'Take A',
      source: { kind: 'recording', title: 'Take 1', recordedAt: 1 },
      dsp: rushedDsp,
      cadence: rushedCadence,
    });
    const takeB = createTakeSnapshot({
      label: 'Take B',
      source: { kind: 'recording', title: 'Take 2', recordedAt: 2 },
      dsp: balancedDsp,
      cadence: balancedCadence,
    });

    const deltas = computeTakeDelta(takeA, takeB);
    const scoreRow = deltas.find((d) => d.metric === 'Cadence Score');
    const fillerRow = deltas.find((d) => d.metric === 'Filler Density');
    expect(scoreRow?.improved).toBe(true);
    expect(scoreRow?.delta).toBeGreaterThan(20);
    expect(fillerRow?.improved).toBe(true);
    expect(fillerRow?.delta).toBeLessThan(0);
  });
});
