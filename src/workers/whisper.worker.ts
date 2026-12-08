/// <reference lib="webworker" />

import {
  env,
  pipeline,
  type AutomaticSpeechRecognitionOutput,
  type AutomaticSpeechRecognitionPipeline,
  type ProgressInfo,
} from '@huggingface/transformers';
import type {
  RawWhisperChunk,
  WhisperBackend,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from '../types';

const MODEL_ID = 'Xenova/whisper-tiny.en';

// Always fetch from Hugging Face Hub and reuse browser Cache API (never probe /models/* locally).
env.allowLocalModels = false;
env.useBrowserCache = true;

interface LoadedEngine {
  readonly transcriber: AutomaticSpeechRecognitionPipeline;
  readonly backend: WhisperBackend;
  readonly fallbackReason?: string;
}

let cachedEngine: LoadedEngine | null = null;
let loadingPromise: Promise<LoadedEngine> | null = null;
let latestJobId = 0;
let inferenceChain: Promise<void> = Promise.resolve();

function post(message: WorkerOutboundMessage): void {
  self.postMessage(message);
}

/**
 * Serialize ONNX/Transformers.js inference calls and skip any queued job that
 * has already been superseded before invoking engine.transcriber().
 */
function enqueueInference<T>(jobId: number, task: () => Promise<T>): Promise<T> {
  const run = inferenceChain.then(async () => {
    if (jobId !== latestJobId) {
      throw new Error('SUPERSEDED');
    }
    return task();
  });
  inferenceChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function detectWebGpuSupport(): Promise<{ available: boolean; reason?: string }> {
  const nav = self.navigator as Navigator & {
    gpu?: { requestAdapter?: () => Promise<unknown | null> };
  };
  if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
    return { available: false, reason: 'WebGPU API unavailable in this browser' };
  }
  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) {
      return { available: false, reason: 'No active WebGPU adapter exposed' };
    }
    return { available: true };
  } catch (error) {
    return {
      available: false,
      reason: error instanceof Error ? error.message : 'WebGPU adapter request failed',
    };
  }
}

function createProgressTracker(jobId: number | null, backend: WhisperBackend, note?: string) {
  const fileProgress = new Map<string, { loaded: number; total: number }>();
  let lastReported = -1;

  return (info: ProgressInfo) => {
    if (info.status === 'progress' && info.file) {
      const total = info.total > 0 ? info.total : 100;
      fileProgress.set(info.file, { loaded: info.loaded, total });
      let sumLoaded = 0;
      let sumTotal = 0;
      for (const entry of fileProgress.values()) {
        sumLoaded += entry.loaded;
        sumTotal += entry.total;
      }
      const pct = sumTotal > 0 ? Math.min(99, Math.round((sumLoaded / sumTotal) * 100)) : 0;
      if (pct !== lastReported) {
        lastReported = pct;
        post({
          type: 'model-progress',
          jobId,
          progressPct: pct,
          file: info.file,
          backend,
          note,
        });
      }
    } else if (info.status === 'initiate' && info.file) {
      if (!fileProgress.has(info.file)) {
        fileProgress.set(info.file, { loaded: 0, total: 1 });
      }
      post({
        type: 'model-progress',
        jobId,
        progressPct: Math.max(2, lastReported),
        file: info.file,
        backend,
        note,
      });
    } else if (info.status === 'done' && info.file) {
      const existing = fileProgress.get(info.file);
      if (existing) {
        fileProgress.set(info.file, { loaded: existing.total, total: existing.total });
      }
    }
  };
}

async function createPipelineForBackend(
  backend: WhisperBackend,
  jobId: number | null,
  note?: string,
): Promise<AutomaticSpeechRecognitionPipeline> {
  const progress_callback = createProgressTracker(jobId, backend, note);
  if (backend === 'webgpu') {
    const asr = await pipeline('automatic-speech-recognition', MODEL_ID, {
      device: 'webgpu',
      dtype: {
        encoder_model: 'fp32',
        decoder_model_merged: 'q4',
      },
      progress_callback,
    });
    return asr;
  }

  const asr = await pipeline('automatic-speech-recognition', MODEL_ID, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback,
  });
  return asr;
}

async function ensureEngine(preferredBackend?: WhisperBackend): Promise<LoadedEngine> {
  if (cachedEngine && (!preferredBackend || cachedEngine.backend === preferredBackend)) {
    return cachedEngine;
  }

  if (loadingPromise) {
    return loadingPromise;
  }

  // Shared model downloads broadcast jobId: null so switching samples mid-download
  // keeps progress updates flowing cleanly on the main thread.
  loadingPromise = (async () => {
    const gpuProbe =
      preferredBackend === 'wasm'
        ? { available: false, reason: 'WASM q8 explicitly requested' }
        : await detectWebGpuSupport();

    if (gpuProbe.available) {
      try {
        post({
          type: 'model-progress',
          jobId: null,
          progressPct: 3,
          file: 'Initializing WebGPU backend...',
          backend: 'webgpu',
        });
        const transcriber = await createPipelineForBackend('webgpu', null);
        cachedEngine = { transcriber, backend: 'webgpu' };
        return cachedEngine;
      } catch (gpuError) {
        const reason =
          gpuError instanceof Error ? gpuError.message : 'WebGPU initialization failed';
        post({
          type: 'model-progress',
          jobId: null,
          progressPct: 5,
          file: 'Falling back to WASM q8...',
          backend: 'wasm',
          note: `WebGPU fallback: ${reason}`,
        });
        const transcriber = await createPipelineForBackend('wasm', null, `Fallback: ${reason}`);
        cachedEngine = { transcriber, backend: 'wasm', fallbackReason: reason };
        return cachedEngine;
      }
    }

    const fallbackReason = gpuProbe.reason;
    post({
      type: 'model-progress',
      jobId: null,
      progressPct: 3,
      file: 'Initializing WASM q8 backend...',
      backend: 'wasm',
      note: fallbackReason,
    });
    const transcriber = await createPipelineForBackend('wasm', null, fallbackReason);
    cachedEngine = { transcriber, backend: 'wasm', fallbackReason };
    return cachedEngine;
  })();

  try {
    return await loadingPromise;
  } finally {
    loadingPromise = null;
  }
}

function extractRawChunks(output: AutomaticSpeechRecognitionOutput): {
  readonly text: string;
  readonly chunks: readonly RawWhisperChunk[];
} {
  const text = typeof output.text === 'string' ? output.text.trim() : '';
  const rawChunks: RawWhisperChunk[] = [];

  if (Array.isArray(output.chunks)) {
    for (const chunk of output.chunks) {
      if (!chunk || typeof chunk.text !== 'string') continue;
      const start =
        Array.isArray(chunk.timestamp) && typeof chunk.timestamp[0] === 'number'
          ? chunk.timestamp[0]
          : null;
      const end =
        Array.isArray(chunk.timestamp) && typeof chunk.timestamp[1] === 'number'
          ? chunk.timestamp[1]
          : null;
      rawChunks.push({
        text: chunk.text,
        timestamp: [start, end],
      });
    }
  }

  return { text, chunks: rawChunks };
}

async function runInferenceWithFallback(
  audio: Float32Array,
  jobId: number,
  preferredBackend?: WhisperBackend,
): Promise<{
  readonly text: string;
  readonly chunks: readonly RawWhisperChunk[];
  readonly backend: WhisperBackend;
  readonly inferenceMs: number;
  readonly fallbackReason?: string;
}> {
  let engine = await ensureEngine(preferredBackend);
  if (jobId !== latestJobId) {
    throw new Error('SUPERSEDED');
  }

  return enqueueInference(jobId, async () => {
    if (jobId !== latestJobId) {
      throw new Error('SUPERSEDED');
    }

    post({
      type: 'transcribing',
      jobId,
      backend: engine.backend,
    });

    const startedAt = performance.now();
    try {
      const rawResult = await engine.transcriber(audio, {
        return_timestamps: 'word',
        chunk_length_s: 30,
        stride_length_s: 5,
      });
      const single = Array.isArray(rawResult) ? rawResult[0] : rawResult;
      if (!single) {
        throw new Error('Whisper returned an empty transcription result');
      }
      const parsed = extractRawChunks(single);
      return {
        ...parsed,
        backend: engine.backend,
        inferenceMs: performance.now() - startedAt,
        fallbackReason: engine.fallbackReason,
      };
    } catch (err) {
      if (jobId !== latestJobId) {
        throw new Error('SUPERSEDED');
      }
      if (engine.backend === 'webgpu') {
        const reason =
          err instanceof Error ? err.message : 'WebGPU inference error; retrying on WASM q8';
        cachedEngine = null;
        engine = await ensureEngine('wasm');
        if (jobId !== latestJobId) {
          throw new Error('SUPERSEDED');
        }
        post({
          type: 'transcribing',
          jobId,
          backend: 'wasm',
        });
        const retryStart = performance.now();
        const rawRetry = await engine.transcriber(audio, {
          return_timestamps: 'word',
          chunk_length_s: 30,
          stride_length_s: 5,
        });
        const singleRetry = Array.isArray(rawRetry) ? rawRetry[0] : rawRetry;
        if (!singleRetry) {
          throw new Error('Whisper WASM fallback returned empty output');
        }
        const parsedRetry = extractRawChunks(singleRetry);
        return {
          ...parsedRetry,
          backend: 'wasm',
          inferenceMs: performance.now() - retryStart,
          fallbackReason: reason,
        };
      }
      throw err;
    }
  });
}

self.addEventListener('message', async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'warmup') {
    try {
      await ensureEngine(msg.preferredBackend);
    } catch (error) {
      post({
        type: 'error',
        jobId: null,
        message: error instanceof Error ? error.message : 'Model warmup failed',
      });
    }
    return;
  }

  if (msg.type === 'transcribe') {
    latestJobId = msg.jobId;
    try {
      const outcome = await runInferenceWithFallback(msg.audio, msg.jobId, msg.preferredBackend);
      if (msg.jobId !== latestJobId) return;
      post({
        type: 'result',
        jobId: msg.jobId,
        backend: outcome.backend,
        inferenceMs: outcome.inferenceMs,
        fallbackReason: outcome.fallbackReason,
        text: outcome.text,
        chunks: outcome.chunks,
      });
    } catch (error) {
      if (error instanceof Error && error.message === 'SUPERSEDED') return;
      if (msg.jobId !== latestJobId) return;
      post({
        type: 'error',
        jobId: msg.jobId,
        message:
          error instanceof Error
            ? error.message
            : 'Local Whisper transcription failed unexpectedly',
      });
    }
  }
});
