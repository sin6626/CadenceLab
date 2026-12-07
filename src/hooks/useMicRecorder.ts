import { useCallback, useEffect, useRef, useState } from 'react';

export interface MicRecorderState {
  readonly isRecording: boolean;
  readonly elapsedSec: number;
  readonly vuLevel: number;
  readonly error: string | null;
}

export function useMicRecorder(onRecordingComplete: (blob: Blob, durationSec: number) => void) {
  const [state, setState] = useState<MicRecorderState>({
    isRecording: false,
    elapsedSec: 0,
    vuLevel: 0,
    error: null,
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const onCompleteRef = useRef(onRecordingComplete);
  onCompleteRef.current = onRecordingComplete;

  const teardownMedia = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    mediaRecorderRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      teardownMedia();
    };
  }, [teardownMedia]);

  const startRecording = useCallback(async () => {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setState((prev) => ({
        ...prev,
        error: 'Microphone capture requires a secure context (HTTPS or localhost).',
      }));
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeCandidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'];
      const chosenMime = mimeCandidates.find(
        (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m),
      );

      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const elapsed = Math.max(0.1, (performance.now() - startedAtRef.current) / 1000);
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        teardownMedia();
        setState({
          isRecording: false,
          elapsedSec: 0,
          vuLevel: 0,
          error: null,
        });
        if (blob.size > 0) {
          onCompleteRef.current(blob, elapsed);
        }
      };

      // Live VU meter via Web Audio AnalyserNode
      const audioCtx = new AudioContext();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const timeDomain = new Float32Array(analyser.fftSize);
      startedAtRef.current = performance.now();
      mediaRecorderRef.current = recorder;
      recorder.start(250);

      setState({
        isRecording: true,
        elapsedSec: 0,
        vuLevel: 0,
        error: null,
      });

      const pollMeter = () => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
        analyser.getFloatTimeDomainData(timeDomain);
        let sumSq = 0;
        for (let i = 0; i < timeDomain.length; i++) {
          const s = timeDomain[i] ?? 0;
          sumSq += s * s;
        }
        const rms = Math.sqrt(sumSq / timeDomain.length);
        const normalizedVu = Math.min(1, rms * 4.5);
        const elapsedSec = (performance.now() - startedAtRef.current) / 1000;

        setState({
          isRecording: true,
          elapsedSec,
          vuLevel: normalizedVu,
          error: null,
        });
        rafRef.current = requestAnimationFrame(pollMeter);
      };

      rafRef.current = requestAnimationFrame(pollMeter);
    } catch (error) {
      teardownMedia();
      setState({
        isRecording: false,
        elapsedSec: 0,
        vuLevel: 0,
        error:
          error instanceof Error
            ? error.message
            : 'Microphone permission denied or unavailable.',
      });
    }
  }, [teardownMedia]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state === 'recording') {
      recorder.stop();
    } else {
      teardownMedia();
      setState((prev) => ({ ...prev, isRecording: false, vuLevel: 0 }));
    }
  }, [teardownMedia]);

  return {
    ...state,
    startRecording,
    stopRecording,
  };
}
