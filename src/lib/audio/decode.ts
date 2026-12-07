import { extractMonoFromAudioBuffer } from './dsp';

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Web Audio API is not supported in this browser.');
    }
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

export interface DecodedAudioPayload {
  readonly pcm16k: Float32Array;
  readonly durationSec: number;
  readonly playbackUrl: string;
  readonly isObjectUrl: boolean;
}

export async function decodeAudioFromBlob(blob: Blob): Promise<DecodedAudioPayload> {
  const arrayBuffer = await blob.arrayBuffer();
  const ctx = getAudioContext();
  // Copy ArrayBuffer because decodeAudioData detaches the input buffer in some engines.
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  const pcm16k = extractMonoFromAudioBuffer(audioBuffer);
  const playbackUrl = URL.createObjectURL(blob);
  return {
    pcm16k,
    durationSec: audioBuffer.duration,
    playbackUrl,
    isObjectUrl: true,
  };
}

export async function decodeAudioFromUrl(url: string): Promise<DecodedAudioPayload> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch sample audio (${response.status} ${response.statusText})`);
  }
  const arrayBuffer = await response.arrayBuffer();
  const ctx = getAudioContext();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  const pcm16k = extractMonoFromAudioBuffer(audioBuffer);
  return {
    pcm16k,
    durationSec: audioBuffer.duration,
    playbackUrl: url,
    isObjectUrl: false,
  };
}
