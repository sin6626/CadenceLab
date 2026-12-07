import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  analyzeAudioDsp,
  estimateYinPitch,
  resampleMono,
  TARGET_SAMPLE_RATE,
} from '../src/lib/audio/dsp';

function makeSine(hz: number, durationSec: number, sampleRate = TARGET_SAMPLE_RATE, amp = 0.5): Float32Array {
  const len = Math.round(durationSec * sampleRate);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * hz * i) / sampleRate);
  }
  return out;
}

function concatArrays(parts: readonly Float32Array[]): Float32Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function loadWavPcm16Mono(filePath: string): { samples: Float32Array; sampleRate: number } {
  const buf = fs.readFileSync(filePath);
  const sampleRate = buf.readUInt32LE(24);
  // Locate "data" chunk cleanly (ffmpeg may include LIST/INFO metadata chunks)
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === 'data') {
      const sampleCount = Math.floor(chunkSize / 2);
      const samples = new Float32Array(sampleCount);
      const dataStart = offset + 8;
      for (let i = 0; i < sampleCount; i++) {
        samples[i] = buf.readInt16LE(dataStart + i * 2) / 32768;
      }
      return { samples, sampleRate };
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  throw new Error(`No data chunk found in WAV: ${filePath}`);
}

describe('Web Audio DSP engine', () => {
  it('handles pure silence safely without NaN or phantom stalls', () => {
    const silence = new Float32Array(TARGET_SAMPLE_RATE * 3);
    const res = analyzeAudioDsp(silence, TARGET_SAMPLE_RATE);

    expect(res.durationSec).toBeCloseTo(3, 2);
    expect(res.pauses).toHaveLength(0);
    expect(res.stallCount).toBe(0);
    expect(res.pitchStats.medianHz).toBeNull();
    expect(res.pitchStats.rangeSemitones).toBe(0);
    expect(res.clippingRatio).toBe(0);
  });

  it('tracks fundamental frequency accurately with YIN and computes semitone span', () => {
    const lowTone = makeSine(130, 1.0);
    const highTone = makeSine(260, 1.0);
    const combined = concatArrays([lowTone, highTone]);

    const lowEstimate = estimateYinPitch(lowTone, 0, 800, TARGET_SAMPLE_RATE);
    expect(lowEstimate.hz).not.toBeNull();
    expect(lowEstimate.hz ?? 0).toBeGreaterThan(128);
    expect(lowEstimate.hz ?? 0).toBeLessThan(132);

    const dsp = analyzeAudioDsp(combined, TARGET_SAMPLE_RATE);
    expect(dsp.pitchStats.p10Hz).not.toBeNull();
    expect(dsp.pitchStats.p90Hz).not.toBeNull();
    // 130 Hz to 260 Hz is exactly 1 octave = 12 semitones.
    expect(dsp.pitchStats.rangeSemitones).toBeGreaterThan(11.4);
    expect(dsp.pitchStats.rangeSemitones).toBeLessThan(12.6);
    expect(dsp.pitchStats.monotoneWarning).toBe(false);
  });

  it('classifies deliberate pauses vs >2.0s dead-air stalls and ignores outer silence', () => {
    const leadSilence = new Float32Array(TARGET_SAMPLE_RATE * 2.5);
    const seg1 = makeSine(180, 1.5, TARGET_SAMPLE_RATE, 0.35);
    const deliberateGap = new Float32Array(TARGET_SAMPLE_RATE * 1.1);
    const seg2 = makeSine(195, 1.5, TARGET_SAMPLE_RATE, 0.35);
    const stallGap = new Float32Array(TARGET_SAMPLE_RATE * 2.4);
    const seg3 = makeSine(175, 1.5, TARGET_SAMPLE_RATE, 0.35);
    const trailSilence = new Float32Array(TARGET_SAMPLE_RATE * 2.5);

    const signal = concatArrays([
      leadSilence,
      seg1,
      deliberateGap,
      seg2,
      stallGap,
      seg3,
      trailSilence,
    ]);
    const dsp = analyzeAudioDsp(signal, TARGET_SAMPLE_RATE);

    expect(dsp.deliberatePauseCount).toBe(1);
    expect(dsp.stallCount).toBe(1);
    expect(dsp.pauses).toHaveLength(2);
    expect(dsp.pauses[0]?.kind).toBe('deliberate');
    expect(dsp.pauses[1]?.kind).toBe('stall');
  });

  it('detects clipped waveforms and low SNR broadband noise', () => {
    const len = TARGET_SAMPLE_RATE * 2;
    const clippedNoise = new Float32Array(len);
    let seed = 42;
    for (let i = 0; i < len; i++) {
      // Deterministic PRNG noise pushed into hard clipping
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const noise = (seed / 0xffffffff) * 2 - 1;
      clippedNoise[i] = Math.max(-1, Math.min(1, noise * 1.8));
    }

    const dsp = analyzeAudioDsp(clippedNoise, TARGET_SAMPLE_RATE);
    expect(dsp.clippingRatio).toBeGreaterThan(0.35);
    expect(dsp.snrDb).toBeLessThan(6);
  });

  it('resamples 48kHz audio down to 16kHz accurately', () => {
    const tone48k = makeSine(200, 1.0, 48000, 0.5);
    const resampled = resampleMono(tone48k, 48000, 16000);
    expect(resampled.length).toBe(16000);
    const pitch = estimateYinPitch(resampled, 0, 800, 16000);
    expect(pitch.hz ?? 0).toBeGreaterThan(197);
    expect(pitch.hz ?? 0).toBeLessThan(203);
  });

  it('verifies real acoustic diagnostics on built-in WAV samples', () => {
    const samplesDir = path.resolve(import.meta.dirname, '..', 'public', 'samples');

    const defense = loadWavPcm16Mono(path.join(samplesDir, 'filler-defense.wav'));
    const defenseDsp = analyzeAudioDsp(defense.samples, defense.sampleRate);
    expect(defenseDsp.stallCount).toBeGreaterThanOrEqual(1);
    expect(defenseDsp.snrDb).toBeGreaterThan(15);
    expect(defenseDsp.pitchStats.medianHz).not.toBeNull();

    const noisy = loadWavPcm16Mono(path.join(samplesDir, 'noisy-mumble-failure.wav'));
    const noisyDsp = analyzeAudioDsp(noisy.samples, noisy.sampleRate);
    expect(noisyDsp.snrDb).toBeLessThan(defenseDsp.snrDb - 10);
  });
});
