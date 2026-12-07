import type { DspAnalysis, PauseSegment, PitchPoint, PitchStats, RmsFrame } from '../../types';

export const TARGET_SAMPLE_RATE = 16000;
const WAVEFORM_BIN_COUNT = 280;
const FRAME_MS = 50;
const HOP_MS = 25;
const MIN_F0_HZ = 75;
const MAX_F0_HZ = 380;
const YIN_THRESHOLD = 0.18;
const DELIBERATE_PAUSE_MIN_SEC = 0.8;
const STALL_PAUSE_MIN_SEC = 2.0;

/**
 * Downmix multi-channel audio and linearly resample to 16kHz mono Float32Array.
 * Pure function so both Web Audio buffers and Vitest fixtures share one path.
 */
export function resampleMono(
  input: Float32Array,
  sourceRate: number,
  targetRate: number = TARGET_SAMPLE_RATE,
): Float32Array {
  if (input.length === 0 || sourceRate <= 0 || targetRate <= 0) {
    return new Float32Array(0);
  }
  if (sourceRate === targetRate) {
    return new Float32Array(input);
  }

  const ratio = sourceRate / targetRate;
  const outputLength = Math.max(1, Math.round(input.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcPos = i * ratio;
    const idx0 = Math.floor(srcPos);
    const idx1 = Math.min(idx0 + 1, input.length - 1);
    const frac = srcPos - idx0;
    const s0 = input[idx0] ?? 0;
    const s1 = input[idx1] ?? 0;
    output[i] = s0 + (s1 - s0) * frac;
  }

  return output;
}

export function extractMonoFromAudioBuffer(buffer: AudioBuffer): Float32Array {
  const length = buffer.length;
  if (length === 0) return new Float32Array(0);

  const channelCount = buffer.numberOfChannels;
  if (channelCount === 1) {
    return resampleMono(buffer.getChannelData(0), buffer.sampleRate, TARGET_SAMPLE_RATE);
  }

  const mixed = new Float32Array(length);
  const scale = 1 / channelCount;
  for (let ch = 0; ch < channelCount; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mixed[i] = (mixed[i] ?? 0) + (data[i] ?? 0) * scale;
    }
  }
  return resampleMono(mixed, buffer.sampleRate, TARGET_SAMPLE_RATE);
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(p * (sorted.length - 1))));
  return sorted[idx] ?? 0;
}

function computePeaks(samples: Float32Array, binCount: number): Float32Array {
  const peaks = new Float32Array(binCount);
  if (samples.length === 0) return peaks;

  const samplesPerBin = samples.length / binCount;
  let globalMax = 0;

  for (let b = 0; b < binCount; b++) {
    const start = Math.floor(b * samplesPerBin);
    const end = Math.max(start + 1, Math.floor((b + 1) * samplesPerBin));
    let sumSq = 0;
    let peak = 0;
    let count = 0;
    for (let i = start; i < end && i < samples.length; i++) {
      const v = Math.abs(samples[i] ?? 0);
      if (v > peak) peak = v;
      sumSq += v * v;
      count++;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    // Blend RMS and peak for a tactile DAW envelope that preserves speech transients.
    const visual = rms * 0.65 + peak * 0.35;
    peaks[b] = visual;
    if (visual > globalMax) globalMax = visual;
  }

  if (globalMax > 0.0005) {
    const norm = 1 / globalMax;
    for (let b = 0; b < binCount; b++) {
      peaks[b] = Math.min(1, (peaks[b] ?? 0) * norm);
    }
  }

  return peaks;
}

/**
 * YIN fundamental frequency estimator on a single frame.
 * Returns { hz, clarity } where clarity = 1 - cmndfMin.
 */
export function estimateYinPitch(
  samples: Float32Array,
  startIdx: number,
  frameSize: number,
  sampleRate: number,
): { readonly hz: number | null; readonly clarity: number } {
  const maxLag = Math.min(Math.floor(sampleRate / MIN_F0_HZ), Math.floor(frameSize / 2) - 1);
  const minLag = Math.max(2, Math.floor(sampleRate / MAX_F0_HZ));

  if (maxLag <= minLag || startIdx + frameSize > samples.length) {
    return { hz: null, clarity: 0 };
  }

  // Remove DC offset to prevent bias in difference function.
  let mean = 0;
  for (let i = 0; i < frameSize; i++) {
    mean += samples[startIdx + i] ?? 0;
  }
  mean /= frameSize;

  const half = Math.floor(frameSize / 2);
  const diff = new Float32Array(maxLag + 1);
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let j = 0; j < half; j++) {
      const a = (samples[startIdx + j] ?? 0) - mean;
      const b = (samples[startIdx + j + tau] ?? 0) - mean;
      const d = a - b;
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference function (CMNDF).
  const cmndf = new Float32Array(maxLag + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    const val = diff[tau] ?? 0;
    runningSum += val;
    cmndf[tau] = runningSum > 1e-12 ? (val * tau) / runningSum : 1;
  }

  // First dip below YIN_THRESHOLD gives the fundamental rather than an octave subharmonic.
  let bestTau = -1;
  for (let tau = minLag; tau <= maxLag; tau++) {
    if ((cmndf[tau] ?? 1) < YIN_THRESHOLD) {
      while (tau + 1 <= maxLag && (cmndf[tau + 1] ?? 1) < (cmndf[tau] ?? 1)) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1) {
    return { hz: null, clarity: 0 };
  }

  // Parabolic interpolation around bestTau for sub-sample frequency precision.
  let refinedTau = bestTau;
  if (bestTau > minLag && bestTau < maxLag) {
    const s0 = cmndf[bestTau - 1] ?? 0;
    const s1 = cmndf[bestTau] ?? 0;
    const s2 = cmndf[bestTau + 1] ?? 0;
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-9) {
      const shift = (s2 - s0) / denom;
      if (Math.abs(shift) <= 1) {
        refinedTau = bestTau + shift;
      }
    }
  }

  const hz = sampleRate / refinedTau;
  const minVal = cmndf[bestTau] ?? 1;
  const clarity = Math.max(0, Math.min(1, 1 - minVal));
  if (hz < MIN_F0_HZ || hz > MAX_F0_HZ || !Number.isFinite(hz)) {
    return { hz: null, clarity: 0 };
  }

  return { hz, clarity };
}

function medianFilterPitch(rawHz: readonly (number | null)[]): (number | null)[] {
  const out: (number | null)[] = new Array(rawHz.length).fill(null);
  for (let i = 0; i < rawHz.length; i++) {
    if (rawHz[i] === null) continue;
    const window: number[] = [];
    for (let k = Math.max(0, i - 2); k <= Math.min(rawHz.length - 1, i + 2); k++) {
      const v = rawHz[k];
      if (v !== null && v !== undefined) window.push(v);
    }
    if (window.length >= 2) {
      window.sort((a, b) => a - b);
      out[i] = window[Math.floor(window.length / 2)] ?? null;
    } else {
      out[i] = rawHz[i] ?? null;
    }
  }
  return out;
}

export function analyzeAudioDsp(
  samples: Float32Array,
  sampleRate: number = TARGET_SAMPLE_RATE,
): DspAnalysis {
  const durationSec = sampleRate > 0 ? samples.length / sampleRate : 0;
  const peaks = computePeaks(samples, WAVEFORM_BIN_COUNT);

  if (samples.length === 0 || durationSec <= 0) {
    return {
      durationSec: 0,
      sampleRate,
      peaks,
      rmsFrames: [],
      pauses: [],
      stallCount: 0,
      deliberatePauseCount: 0,
      pitchTrack: [],
      pitchStats: {
        medianHz: null,
        minHz: null,
        maxHz: null,
        p10Hz: null,
        p90Hz: null,
        rangeSemitones: 0,
        voicedRatio: 0,
        monotoneWarning: false,
        octaveJumpCount: 0,
      },
      snrDb: 0,
      clippingRatio: 0,
      speechSec: 0,
      pauseRatio: 0,
    };
  }

  // Count clipped samples near +/-1.0 full scale.
  let clipped = 0;
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i] ?? 0) >= 0.97) {
      clipped++;
    }
  }
  const clippingRatio = clipped / samples.length;

  const frameSize = Math.max(256, Math.round((FRAME_MS / 1000) * sampleRate));
  const hopSize = Math.max(128, Math.round((HOP_MS / 1000) * sampleRate));
  const frameRmsValues: number[] = [];
  const frameTimes: number[] = [];

  for (let offset = 0; offset + frameSize <= samples.length; offset += hopSize) {
    let sumSq = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = samples[offset + i] ?? 0;
      sumSq += s * s;
    }
    frameRmsValues.push(Math.sqrt(sumSq / frameSize));
    frameTimes.push((offset + frameSize * 0.5) / sampleRate);
  }

  const sortedRms = [...frameRmsValues].sort((a, b) => a - b);
  const noiseFloorRms = Math.max(1e-5, percentile(sortedRms, 0.12));
  const speechPeakRms = Math.max(noiseFloorRms, percentile(sortedRms, 0.9));
  const dynamicRatio = speechPeakRms / noiseFloorRms;
  const snrDb = Math.max(0, Math.min(60, 20 * Math.log10(dynamicRatio)));

  // Adaptive VAD threshold: when a clip has no silent gaps (low dynamicRatio but loud signal),
  // avoid letting noiseFloorRms * 2.1 exceed active speech amplitude.
  const hasRealSignal = speechPeakRms > 0.008;
  const vadThreshold = !hasRealSignal
    ? 0.015
    : dynamicRatio > 2.5
      ? Math.min(speechPeakRms * 0.42, Math.max(0.012, noiseFloorRms * 1.9, speechPeakRms * 0.16))
      : Math.min(0.025, speechPeakRms * 0.25);

  // Hysteresis smoothing so single-frame consonant dips do not fragment speech.
  const rawSpeechFlags = frameRmsValues.map((rms) => rms >= vadThreshold);
  const smoothedSpeechFlags = [...rawSpeechFlags];
  const bridgeMaxFrames = Math.round(0.18 / (HOP_MS / 1000)); // bridge dips < 180ms
  let i = 0;
  while (i < smoothedSpeechFlags.length) {
    if (!smoothedSpeechFlags[i]) {
      let j = i;
      while (j < smoothedSpeechFlags.length && !smoothedSpeechFlags[j]) {
        j++;
      }
      const gapLen = j - i;
      if (i > 0 && j < smoothedSpeechFlags.length && gapLen <= bridgeMaxFrames) {
        for (let k = i; k < j; k++) {
          smoothedSpeechFlags[k] = true;
        }
      }
      i = j;
    } else {
      i++;
    }
  }

  const rmsFrames: RmsFrame[] = frameRmsValues.map((rms, idx) => ({
    timeSec: frameTimes[idx] ?? 0,
    rms,
    db: 20 * Math.log10(Math.max(1e-5, rms)),
    isSpeech: smoothedSpeechFlags[idx] ?? false,
  }));

  // Locate interior pauses (ignoring leading/trailing silence outside active speech bounds).
  const firstSpeechIdx = rmsFrames.findIndex((f) => f.isSpeech);
  let lastSpeechIdx = -1;
  for (let idx = rmsFrames.length - 1; idx >= 0; idx--) {
    if (rmsFrames[idx]?.isSpeech) {
      lastSpeechIdx = idx;
      break;
    }
  }

  const pauses: PauseSegment[] = [];
  if (firstSpeechIdx !== -1 && lastSpeechIdx > firstSpeechIdx) {
    let idx = firstSpeechIdx;
    while (idx <= lastSpeechIdx) {
      if (!rmsFrames[idx]?.isSpeech) {
        const startIdx = idx;
        while (idx <= lastSpeechIdx && !rmsFrames[idx]?.isSpeech) {
          idx++;
        }
        const endIdx = idx - 1;
        const startSec = Math.max(0, (rmsFrames[startIdx]?.timeSec ?? 0) - HOP_MS / 2000);
        const endSec = Math.min(durationSec, (rmsFrames[endIdx]?.timeSec ?? 0) + HOP_MS / 2000);
        const dur = endSec - startSec;
        if (dur >= DELIBERATE_PAUSE_MIN_SEC) {
          pauses.push({
            startSec,
            endSec,
            durationSec: dur,
            kind: dur >= STALL_PAUSE_MIN_SEC ? 'stall' : 'deliberate',
          });
        }
      } else {
        idx++;
      }
    }
  }

  // Pitch contour via YIN on speech frames (hop = 50ms for crisp 20Hz contour).
  const pitchFrameSize = Math.max(512, Math.round(0.05 * sampleRate));
  const pitchHop = Math.max(256, Math.round(0.05 * sampleRate));
  const rawPitchHz: (number | null)[] = [];
  const rawPitchTimes: number[] = [];
  const rawPitchClarity: number[] = [];

  for (let offset = 0; offset + pitchFrameSize <= samples.length; offset += pitchHop) {
    const centerTime = (offset + pitchFrameSize * 0.5) / sampleRate;
    const frameIndex = Math.min(
      rmsFrames.length - 1,
      Math.max(0, Math.round(centerTime / (HOP_MS / 1000))),
    );
    const frame = rmsFrames[frameIndex];
    rawPitchTimes.push(centerTime);

    if (!frame || !frame.isSpeech || frame.rms < vadThreshold * 1.15) {
      rawPitchHz.push(null);
      rawPitchClarity.push(0);
      continue;
    }

    const res = estimateYinPitch(samples, offset, pitchFrameSize, sampleRate);
    rawPitchHz.push(res.hz);
    rawPitchClarity.push(res.clarity);
  }

  // Count raw octave-halving/doubling jumps before median smoothing for Failure Lab telemetry.
  let octaveJumpCount = 0;
  let prevRawHz: number | null = null;
  for (const hz of rawPitchHz) {
    if (hz !== null && prevRawHz !== null) {
      const ratio = hz > prevRawHz ? hz / prevRawHz : prevRawHz / hz;
      if (ratio >= 1.75 && ratio <= 2.25) {
        octaveJumpCount++;
      }
    }
    if (hz !== null) {
      prevRawHz = hz;
    }
  }

  const smoothedHz = medianFilterPitch(rawPitchHz);
  const validHz = smoothedHz.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const medianHz = validHz.length > 0 ? percentile(validHz, 0.5) : null;
  const p10Hz = validHz.length >= 4 ? percentile(validHz, 0.1) : (validHz[0] ?? null);
  const p90Hz = validHz.length >= 4 ? percentile(validHz, 0.9) : (validHz[validHz.length - 1] ?? null);
  const minHz = validHz[0] ?? null;
  const maxHz = validHz[validHz.length - 1] ?? null;

  const rangeSemitones =
    p10Hz !== null && p90Hz !== null && p10Hz > 0
      ? Math.max(0, 12 * Math.log2(p90Hz / p10Hz))
      : 0;

  const pitchTrack: PitchPoint[] = smoothedHz.map((hz, idx) => ({
    timeSec: rawPitchTimes[idx] ?? 0,
    hz,
    semitone: hz !== null && medianHz !== null && medianHz > 0 ? 12 * Math.log2(hz / medianHz) : null,
    clarity: rawPitchClarity[idx] ?? 0,
  }));

  const speechFramesCount = rmsFrames.filter((f) => f.isSpeech).length;
  const speechSec = speechFramesCount * (HOP_MS / 1000);
  const totalPauseSec = pauses.reduce((acc, p) => acc + p.durationSec, 0);
  const pauseRatio = durationSec > 0 ? Math.min(1, totalPauseSec / durationSec) : 0;

  const voicedRatio =
    speechFramesCount > 0 ? Math.min(1, validHz.length / Math.max(1, speechFramesCount * 0.5)) : 0;

  const pitchStats: PitchStats = {
    medianHz,
    minHz,
    maxHz,
    p10Hz,
    p90Hz,
    rangeSemitones,
    voicedRatio,
    monotoneWarning: validHz.length >= 6 && rangeSemitones < 3.5,
    octaveJumpCount,
  };

  return {
    durationSec,
    sampleRate,
    peaks,
    rmsFrames,
    pauses,
    stallCount: pauses.filter((p) => p.kind === 'stall').length,
    deliberatePauseCount: pauses.filter((p) => p.kind === 'deliberate').length,
    pitchTrack,
    pitchStats,
    snrDb,
    clippingRatio,
    speechSec,
    pauseRatio,
  };
}
