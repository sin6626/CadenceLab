import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  RawWhisperChunk,
  WhisperBackend,
  WhisperJobState,
  WorkerInboundMessage,
  WorkerOutboundMessage,
} from '../types';

export interface WhisperTranscriptionOutcome {
  readonly jobId: number;
  readonly backend: WhisperBackend;
  readonly inferenceMs: number;
  readonly fallbackReason?: string;
  readonly text: string;
  readonly chunks: readonly RawWhisperChunk[];
}

export function useWhisperWorker(onResult: (outcome: WhisperTranscriptionOutcome) => void) {
  const workerRef = useRef<Worker | null>(null);
  const jobIdRef = useRef(0);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const [jobState, setJobState] = useState<WhisperJobState>({ status: 'idle' });
  const [activeBackend, setActiveBackend] = useState<WhisperBackend | null>(null);
  const [fallbackReason, setFallbackReason] = useState<string | undefined>(undefined);

  useEffect(() => {
    const worker = new Worker(new URL('../workers/whisper.worker.ts', import.meta.url), {
      type: 'module',
    });
    workerRef.current = worker;

    const handleMessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.jobId !== null && msg.jobId !== jobIdRef.current) {
        return;
      }

      switch (msg.type) {
        case 'model-progress': {
          setActiveBackend(msg.backend);
          setJobState({
            status: 'loading-model',
            progressPct: msg.progressPct,
            file: msg.file,
            backend: msg.backend,
            note: msg.note,
          });
          break;
        }
        case 'transcribing': {
          setActiveBackend(msg.backend);
          setJobState({
            status: 'transcribing',
            backend: msg.backend,
            startedAt: performance.now(),
          });
          break;
        }
        case 'result': {
          setActiveBackend(msg.backend);
          setFallbackReason(msg.fallbackReason);
          setJobState({
            status: 'ready',
            backend: msg.backend,
            inferenceMs: msg.inferenceMs,
            fallbackReason: msg.fallbackReason,
          });
          onResultRef.current({
            jobId: msg.jobId,
            backend: msg.backend,
            inferenceMs: msg.inferenceMs,
            fallbackReason: msg.fallbackReason,
            text: msg.text,
            chunks: msg.chunks,
          });
          break;
        }
        case 'error': {
          setJobState({
            status: 'error',
            message: msg.message,
            recoverable: true,
          });
          break;
        }
        default: {
          const _exhaustive: never = msg;
          return _exhaustive;
        }
      }
    };

    const handleError = (event: ErrorEvent) => {
      setJobState({
        status: 'error',
        message: event.message || 'Whisper Web Worker crashed unexpectedly.',
        recoverable: true,
      });
    };

    worker.addEventListener('message', handleMessage);
    worker.addEventListener('error', handleError);

    return () => {
      worker.removeEventListener('message', handleMessage);
      worker.removeEventListener('error', handleError);
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const transcribe = useCallback((pcm16k: Float32Array, preferredBackend?: WhisperBackend) => {
    const worker = workerRef.current;
    if (!worker) return 0;

    const nextJobId = jobIdRef.current + 1;
    jobIdRef.current = nextJobId;

    // Clone so the caller retains its Float32Array for DSP while transferring zero-copy to worker.
    const transferableCopy = new Float32Array(pcm16k);
    const payload: WorkerInboundMessage = {
      type: 'transcribe',
      jobId: nextJobId,
      audio: transferableCopy,
      preferredBackend,
    };

    setJobState((prev) =>
      prev.status === 'ready'
        ? { status: 'transcribing', backend: prev.backend, startedAt: performance.now() }
        : prev.status === 'loading-model'
          ? prev
          : {
              status: 'loading-model',
              progressPct: 2,
              file: 'Preparing Xenova/whisper-tiny.en...',
              backend: preferredBackend ?? activeBackend ?? 'wasm',
            },
    );

    worker.postMessage(payload, [transferableCopy.buffer]);
    return nextJobId;
  }, [activeBackend]);

  const cancelCurrent = useCallback(() => {
    jobIdRef.current += 1;
    setJobState({ status: 'idle' });
  }, []);

  return {
    jobState,
    activeBackend,
    fallbackReason,
    transcribe,
    cancelCurrent,
  };
}
