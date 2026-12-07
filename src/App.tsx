import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FileText, GitCompare, FlaskConical, AlertTriangle } from 'lucide-react';
import type {
  AudioSource,
  BuiltInSample,
  CadenceAnalysis,
  DspAnalysis,
  TakeSnapshot,
  WhisperBackend,
} from './types';
import { BUILT_IN_SAMPLES, getSampleById } from './data/samples';
import { analyzeAudioDsp } from './lib/audio/dsp';
import { decodeAudioFromBlob, decodeAudioFromUrl } from './lib/audio/decode';
import { analyzeCadence, createTakeSnapshot } from './lib/analysis/cadence';
import { useWhisperWorker, type WhisperTranscriptionOutcome } from './hooks/useWhisperWorker';
import { useMicRecorder } from './hooks/useMicRecorder';
import { HeaderBar } from './components/HeaderBar';
import { SampleBar } from './components/SampleBar';
import { DawTimelineCanvas } from './components/DawTimelineCanvas';
import { TelemetryCards } from './components/TelemetryCards';
import { TranscriptPanel } from './components/TranscriptPanel';
import { ComparePanel } from './components/ComparePanel';
import { FailureLabPanel } from './components/FailureLabPanel';
import { Badge, Tabs, TabsContent, TabsList, TabsTrigger } from './components/ui';
import { panelMotionVariants, smoothSpring } from './lib/motion';

type WorkspaceTab = 'transcript' | 'compare' | 'failure-lab';

function isWorkspaceTab(val: string): val is WorkspaceTab {
  return val === 'transcript' || val === 'compare' || val === 'failure-lab';
}

export function App() {
  const [source, setSource] = useState<AudioSource | null>(null);
  const [dsp, setDsp] = useState<DspAnalysis | null>(null);
  const [cadence, setCadence] = useState<CadenceAnalysis | null>(null);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('transcript');

  const [takeA, setTakeA] = useState<TakeSnapshot | null>(null);
  const [takeB, setTakeB] = useState<TakeSnapshot | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const latestPcmRef = useRef<Float32Array | null>(null);
  const latestDspRef = useRef<DspAnalysis | null>(null);
  const latestSourceRef = useRef<AudioSource | null>(null);
  const rafRef = useRef<number | null>(null);

  const handleWhisperResult = useCallback((outcome: WhisperTranscriptionOutcome) => {
    const activeDsp = latestDspRef.current;
    const activeSource = latestSourceRef.current;
    if (!activeDsp || !activeSource) return;

    const groundTruth =
      activeSource.kind === 'sample' ? activeSource.groundTruth : undefined;

    const result = analyzeCadence({
      transcriptText: outcome.text,
      rawChunks: outcome.chunks,
      dsp: activeDsp,
      groundTruth,
    });
    setCadence(result);
  }, []);

  const { jobState, activeBackend, fallbackReason, transcribe } =
    useWhisperWorker(handleWhisperResult);

  const releasePreviousObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  const ingestDecodedAudio = useCallback(
    (
      nextSource: AudioSource,
      payload: {
        readonly pcm16k: Float32Array;
        readonly playbackUrl: string;
        readonly isObjectUrl: boolean;
      },
    ) => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTimeSec(0);
      setDecodeError(null);

      releasePreviousObjectUrl();
      if (payload.isObjectUrl) {
        objectUrlRef.current = payload.playbackUrl;
      }

      // Stage 1 (Instant): synchronous Web Audio DSP runs in <50ms
      const nextDsp = analyzeAudioDsp(payload.pcm16k, 16000);
      latestPcmRef.current = payload.pcm16k;
      latestDspRef.current = nextDsp;
      latestSourceRef.current = nextSource;

      setSource(nextSource);
      setDsp(nextDsp);
      setCadence(null);
      setPlaybackUrl(payload.playbackUrl);

      // Stage 2 (Async): real local Whisper inference in Web Worker
      transcribe(payload.pcm16k);
    },
    [releasePreviousObjectUrl, transcribe],
  );

  const loadSample = useCallback(
    async (sample: BuiltInSample) => {
      setIsDecoding(true);
      setDecodeError(null);
      try {
        const decoded = await decodeAudioFromUrl(sample.url);
        ingestDecodedAudio(
          {
            kind: 'sample',
            sampleId: sample.id,
            title: sample.title,
            subtitle: sample.subtitle,
            isFailureStressCase: sample.isFailureStressCase,
            groundTruth: sample.groundTruth,
          },
          decoded,
        );
      } catch (error) {
        setDecodeError(
          error instanceof Error ? error.message : 'Unable to decode built-in audio sample.',
        );
      } finally {
        setIsDecoding(false);
      }
    },
    [ingestDecodedAudio],
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      setIsDecoding(true);
      setDecodeError(null);
      try {
        const decoded = await decodeAudioFromBlob(file);
        ingestDecodedAudio(
          {
            kind: 'upload',
            title: file.name.replace(/\.[^.]+$/, ''),
            fileName: file.name,
          },
          decoded,
        );
      } catch (error) {
        setDecodeError(
          error instanceof Error
            ? `Audio decode failed: ${error.message}`
            : 'Unsupported or corrupted audio file.',
        );
      } finally {
        setIsDecoding(false);
      }
    },
    [ingestDecodedAudio],
  );

  const handleRecordingComplete = useCallback(
    async (blob: Blob) => {
      setIsDecoding(true);
      setDecodeError(null);
      try {
        const decoded = await decodeAudioFromBlob(blob);
        const stamp = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        ingestDecodedAudio(
          {
            kind: 'recording',
            title: `Live Mic Take (${stamp})`,
            recordedAt: Date.now(),
          },
          decoded,
        );
      } catch (error) {
        setDecodeError(
          error instanceof Error ? error.message : 'Unable to decode microphone recording.',
        );
      } finally {
        setIsDecoding(false);
      }
    },
    [ingestDecodedAudio],
  );

  const mic = useMicRecorder(handleRecordingComplete);

  const handleToggleRecording = useCallback(() => {
    if (mic.isRecording) {
      mic.stopRecording();
    } else {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      void mic.startRecording();
    }
  }, [mic]);

  const handleRetryWhisper = useCallback(
    (preferredBackend?: WhisperBackend) => {
      const pcm = latestPcmRef.current;
      if (!pcm) return;
      transcribe(pcm, preferredBackend);
    },
    [transcribe],
  );

  const handleRunStressSample = useCallback(() => {
    const stressSample = getSampleById('noisy-mumble-failure');
    if (stressSample) {
      setActiveTab('failure-lab');
      void loadSample(stressSample);
    }
  }, [loadSample]);

  // Boot directly into the Filler-Heavy Defense sample for a zero-friction 5-second demo.
  useEffect(() => {
    const initial = BUILT_IN_SAMPLES[0];
    if (initial) {
      void loadSample(initial);
    }
    return () => {
      releasePreviousObjectUrl();
    };
  }, [loadSample, releasePreviousObjectUrl]);

  // Keep audio element playbackRate & volume synced
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, playbackUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [volume, playbackUrl]);

  // Native 60fps requestAnimationFrame playhead sync while playing
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      if (audioRef.current) {
        setCurrentTimeSec(audioRef.current.currentTime);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !playbackUrl) return;
    if (audio.paused) {
      void audio.play().then(
        () => setIsPlaying(true),
        () => setIsPlaying(false),
      );
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, [playbackUrl]);

  const handleSeek = useCallback((sec: number, autoPlay: boolean = false) => {
    const audio = audioRef.current;
    const maxDur = latestDspRef.current?.durationSec ?? 0;
    const clamped = Math.max(0, Math.min(maxDur, sec));
    setCurrentTimeSec(clamped);
    if (audio) {
      audio.currentTime = clamped;
      if (autoPlay) {
        void audio.play().then(
          () => setIsPlaying(true),
          () => setIsPlaying(false),
        );
      }
    }
  }, []);

  // Global DAW keyboard transport shortcuts (Space play/pause, Left/Right seek ±2s)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.getAttribute('role') === 'slider' ||
          target.getAttribute('role') === 'tab' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === 'Space' && (!target || target.tagName !== 'BUTTON')) {
        event.preventDefault();
        handleTogglePlay();
      } else if (event.code === 'ArrowLeft') {
        event.preventDefault();
        handleSeek((audioRef.current?.currentTime ?? currentTimeSec) - 2, false);
      } else if (event.code === 'ArrowRight') {
        event.preventDefault();
        handleSeek((audioRef.current?.currentTime ?? currentTimeSec) + 2, false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleSeek, currentTimeSec]);

  const canSaveCurrent = Boolean(source && dsp && cadence);

  const handleSaveTakeA = useCallback(() => {
    if (!source || !dsp || !cadence) return;
    setTakeA(createTakeSnapshot({ label: 'Take A', source, dsp, cadence }));
  }, [source, dsp, cadence]);

  const handleSaveTakeB = useCallback(() => {
    if (!source || !dsp || !cadence) return;
    setTakeB(createTakeSnapshot({ label: 'Take B', source, dsp, cadence }));
  }, [source, dsp, cadence]);

  const handleSwapTakes = useCallback(() => {
    setTakeA(takeB);
    setTakeB(takeA);
  }, [takeA, takeB]);

  const isStressSampleActive =
    source?.kind === 'sample' && source.sampleId === 'noisy-mumble-failure';

  const tabItems = useMemo(
    () =>
      [
        {
          id: 'transcript' as const,
          label: 'Diagnostic Transcript & Script',
          icon: FileText,
          badge: cadence ? `${cadence.fillers.length} fillers` : undefined,
          tone: cadence && cadence.fillers.length > 0 ? ('coral' as const) : ('neutral' as const),
        },
        {
          id: 'compare' as const,
          label: 'Take A vs Take B',
          icon: GitCompare,
          badge: takeA && takeB ? 'Delta ready' : undefined,
          tone: 'mint' as const,
        },
        {
          id: 'failure-lab' as const,
          label: 'AI Limitations & Failure Lab',
          icon: FlaskConical,
          badge: cadence?.wer ? `WER ${(cadence.wer.wer * 100).toFixed(0)}%` : 'WER Lab',
          tone:
            cadence?.wer && cadence.wer.wer > 0.2
              ? ('coral' as const)
              : ('cyan' as const),
        },
      ] as const,
    [cadence, takeA, takeB],
  );

  return (
    <div className="min-h-screen text-[#F1F5F9] hardware-grid-bg flex flex-col">
      <HeaderBar
        jobState={jobState}
        activeBackend={activeBackend}
        fallbackReason={fallbackReason}
        onRetryWhisper={() => handleRetryWhisper()}
      />

      <main className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-4 sm:py-5 space-y-4 flex-1">
        {/* Hidden real HTML5 audio element for synchronized playback */}
        <audio
          ref={audioRef}
          src={playbackUrl ?? undefined}
          preload="auto"
          onEnded={() => {
            setIsPlaying(false);
            if (dsp) setCurrentTimeSec(dsp.durationSec);
          }}
          onPause={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
        />

        <SampleBar
          samples={BUILT_IN_SAMPLES}
          currentSource={source}
          isDecoding={isDecoding}
          isRecording={mic.isRecording}
          recordingElapsedSec={mic.elapsedSec}
          vuLevel={mic.vuLevel}
          micError={mic.error}
          onSelectSample={(sample) => void loadSample(sample)}
          onToggleRecording={handleToggleRecording}
          onUploadFile={(file) => void handleUploadFile(file)}
        />

        {decodeError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-[#FF5A67]/50 bg-[#FF5A67]/12 px-4 py-3 text-sm text-[#FF7A85]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{decodeError}</span>
          </div>
        )}

        <DawTimelineCanvas
          source={source}
          dsp={dsp}
          cadence={cadence}
          jobState={jobState}
          isPlaying={isPlaying}
          currentTimeSec={currentTimeSec}
          playbackRate={playbackRate}
          volume={volume}
          onTogglePlay={handleTogglePlay}
          onSeek={handleSeek}
          onChangeRate={setPlaybackRate}
          onChangeVolume={setVolume}
          onRetryWhisper={handleRetryWhisper}
        />

        <TelemetryCards dsp={dsp} cadence={cadence} jobState={jobState} />

        {/* Bottom diagnostic workspace powered by Radix Tabs + shared layoutId spring */}
        <section aria-label="Diagnostic analysis workspace">
          <Tabs
            value={activeTab}
            onValueChange={(next) => {
              if (isWorkspaceTab(next)) setActiveTab(next);
            }}
            className="space-y-3"
          >
            <TabsList aria-label="Diagnostic workspace views" className="w-full sm:w-auto">
              {tabItems.map((tab) => {
                const Icon = tab.icon;
                const selected = activeTab === tab.id;
                return (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    active={selected}
                    layoutId="workspace-tab-pill"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon
                        className={`h-4 w-4 ${selected ? 'text-[#2EE6A6]' : 'text-[#64748B]'}`}
                        aria-hidden="true"
                      />
                      <span>{tab.label}</span>
                    </span>
                    {tab.badge && <Badge tone={tab.tone}>{tab.badge}</Badge>}
                  </TabsTrigger>
                );
              })}
            </TabsList>

            <AnimatePresence mode="wait" initial={false}>
              {activeTab === 'transcript' && (
                <TabsContent key="transcript" value="transcript" forceMount asChild>
                  <motion.div
                    variants={panelMotionVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={smoothSpring}
                  >
                    <TranscriptPanel
                      source={source}
                      dsp={dsp}
                      cadence={cadence}
                      jobState={jobState}
                      activeBackend={activeBackend}
                      currentTimeSec={currentTimeSec}
                      onSeek={handleSeek}
                    />
                  </motion.div>
                </TabsContent>
              )}

              {activeTab === 'compare' && (
                <TabsContent key="compare" value="compare" forceMount asChild>
                  <motion.div
                    variants={panelMotionVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={smoothSpring}
                  >
                    <ComparePanel
                      canSaveCurrent={canSaveCurrent}
                      currentTitle={source?.title ?? null}
                      takeA={takeA}
                      takeB={takeB}
                      onSaveTakeA={handleSaveTakeA}
                      onSaveTakeB={handleSaveTakeB}
                      onSwapTakes={handleSwapTakes}
                      onClearTakes={() => {
                        setTakeA(null);
                        setTakeB(null);
                      }}
                    />
                  </motion.div>
                </TabsContent>
              )}

              {activeTab === 'failure-lab' && (
                <TabsContent key="failure-lab" value="failure-lab" forceMount asChild>
                  <motion.div
                    variants={panelMotionVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                    transition={smoothSpring}
                  >
                    <FailureLabPanel
                      source={source}
                      dsp={dsp}
                      cadence={cadence}
                      activeBackend={activeBackend}
                      fallbackReason={fallbackReason}
                      isStressSampleActive={isStressSampleActive}
                      onRunStressSample={handleRunStressSample}
                    />
                  </motion.div>
                </TabsContent>
              )}
            </AnimatePresence>
          </Tabs>
        </section>
      </main>

      <footer className="border-t border-[#232B36] bg-[#0B0E14]/90 mt-6">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#64748B]">
          <span>CadenceLab · Zero-Upload Local Speech &amp; Pitch Diagnostic Workstation</span>
          <span>Powered by Xenova/whisper-tiny.en (Transformers.js) + Web Audio DSP</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
