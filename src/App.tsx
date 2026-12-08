import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { motion } from 'motion/react';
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
import { findWordAtTime } from './lib/audio/timeline';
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
import { snappySpring } from './lib/motion';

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
  const [quickDemoStep, setQuickDemoStep] = useState<'capturing-a' | 'capturing-b' | null>(null);
  const [lockedTabMinHeight, setLockedTabMinHeight] = useState(0);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const workspaceBodyRef = useRef<HTMLDivElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const latestPcmRef = useRef<Float32Array | null>(null);
  const latestDspRef = useRef<DspAnalysis | null>(null);
  const latestSourceRef = useRef<AudioSource | null>(null);
  const latestCadenceRef = useRef<CadenceAnalysis | null>(null);
  const quickDemoStepRef = useRef<'capturing-a' | 'capturing-b' | null>(null);
  const loadSampleRef = useRef<(sample: BuiltInSample, preserveQuickDemo?: boolean) => Promise<void>>(
    async () => {},
  );
  const loadSeqRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastUiSyncMsRef = useRef(0);
  const lastActiveWordIdxRef = useRef(-1);

  latestCadenceRef.current = cadence;

  const cancelQuickDemo = useCallback(() => {
    quickDemoStepRef.current = null;
    setQuickDemoStep(null);
  }, []);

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

    // Advance 2-step real local AI Quick A/B Demo if active
    const demoStep = quickDemoStepRef.current;
    if (
      demoStep === 'capturing-a' &&
      activeSource.kind === 'sample' &&
      activeSource.sampleId === 'rushed-pitch'
    ) {
      setTakeA(
        createTakeSnapshot({ label: 'Take A', source: activeSource, dsp: activeDsp, cadence: result }),
      );
      const balanced = getSampleById('balanced-keynote');
      if (balanced) {
        quickDemoStepRef.current = 'capturing-b';
        setQuickDemoStep('capturing-b');
        void loadSampleRef.current(balanced, true);
      } else {
        quickDemoStepRef.current = null;
        setQuickDemoStep(null);
      }
    } else if (
      demoStep === 'capturing-b' &&
      activeSource.kind === 'sample' &&
      activeSource.sampleId === 'balanced-keynote'
    ) {
      setTakeB(
        createTakeSnapshot({ label: 'Take B', source: activeSource, dsp: activeDsp, cadence: result }),
      );
      quickDemoStepRef.current = null;
      setQuickDemoStep(null);
    }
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
      lastActiveWordIdxRef.current = -1;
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

  // P1-2: Monotonic loadSeqRef guards prevent older async decodes from overwriting newer selections.
  const loadSample = useCallback(
    async (sample: BuiltInSample, preserveQuickDemo: boolean = false) => {
      if (!preserveQuickDemo) {
        cancelQuickDemo();
      }
      const seq = ++loadSeqRef.current;
      setIsDecoding(true);
      setDecodeError(null);
      try {
        const decoded = await decodeAudioFromUrl(sample.url);
        if (seq !== loadSeqRef.current) {
          if (decoded.isObjectUrl) URL.revokeObjectURL(decoded.playbackUrl);
          return;
        }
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
        if (seq !== loadSeqRef.current) return;
        cancelQuickDemo();
        setDecodeError(
          error instanceof Error ? error.message : 'Unable to decode built-in audio sample.',
        );
      } finally {
        if (seq === loadSeqRef.current) {
          setIsDecoding(false);
        }
      }
    },
    [cancelQuickDemo, ingestDecodedAudio],
  );

  loadSampleRef.current = loadSample;

  const handleUploadFile = useCallback(
    async (file: File) => {
      cancelQuickDemo();
      const seq = ++loadSeqRef.current;
      setIsDecoding(true);
      setDecodeError(null);
      try {
        const decoded = await decodeAudioFromBlob(file);
        if (seq !== loadSeqRef.current) {
          if (decoded.isObjectUrl) URL.revokeObjectURL(decoded.playbackUrl);
          return;
        }
        ingestDecodedAudio(
          {
            kind: 'upload',
            title: file.name.replace(/\.[^.]+$/, ''),
            fileName: file.name,
          },
          decoded,
        );
      } catch (error) {
        if (seq !== loadSeqRef.current) return;
        setDecodeError(
          error instanceof Error
            ? `Audio decode failed: ${error.message}`
            : 'Unsupported or corrupted audio file.',
        );
      } finally {
        if (seq === loadSeqRef.current) {
          setIsDecoding(false);
        }
      }
    },
    [ingestDecodedAudio],
  );

  const handleRecordingComplete = useCallback(
    async (blob: Blob) => {
      const seq = ++loadSeqRef.current;
      setIsDecoding(true);
      setDecodeError(null);
      try {
        const decoded = await decodeAudioFromBlob(blob);
        if (seq !== loadSeqRef.current) {
          if (decoded.isObjectUrl) URL.revokeObjectURL(decoded.playbackUrl);
          return;
        }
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
        if (seq !== loadSeqRef.current) return;
        setDecodeError(
          error instanceof Error ? error.message : 'Unable to decode microphone recording.',
        );
      } finally {
        if (seq === loadSeqRef.current) {
          setIsDecoding(false);
        }
      }
    },
    [ingestDecodedAudio],
  );

  const mic = useMicRecorder(handleRecordingComplete);

  const handleToggleRecording = useCallback(() => {
    cancelQuickDemo();
    if (mic.isRecording) {
      mic.stopRecording();
    } else {
      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      void mic.startRecording();
    }
  }, [cancelQuickDemo, mic]);

  useEffect(() => {
    if (jobState.status === 'error' && quickDemoStepRef.current !== null) {
      cancelQuickDemo();
    }
  }, [cancelQuickDemo, jobState.status]);

  // Prevent scroll clamping / page bounce when switching to a shorter bottom workspace tab.
  const handleWorkspaceTabChange = useCallback((next: string) => {
    if (!isWorkspaceTab(next)) return;
    const container = workspaceBodyRef.current;
    if (container && window.scrollY > 0) {
      const rect = container.getBoundingClientRect();
      const panelTopInDoc = rect.top + window.scrollY;
      const belowPanel = Math.max(
        0,
        document.documentElement.scrollHeight - (panelTopInDoc + rect.height),
      );
      const requiredForScroll = Math.ceil(
        window.scrollY + window.innerHeight - panelTopInDoc - belowPanel + 12,
      );
      if (requiredForScroll > 0) {
        setLockedTabMinHeight((prev) => Math.max(prev, requiredForScroll));
      }
    }
    setActiveTab(next);
  }, []);

  // Gracefully release excess min-height floor as the user scrolls back up (never pulls scrollY).
  useEffect(() => {
    if (lockedTabMinHeight <= 0) return;
    const onScroll = () => {
      const container = workspaceBodyRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const panelTopInDoc = rect.top + window.scrollY;
      const belowPanel = Math.max(
        0,
        document.documentElement.scrollHeight - (panelTopInDoc + rect.height),
      );
      const needed = Math.max(
        0,
        Math.ceil(window.scrollY + window.innerHeight - panelTopInDoc - belowPanel + 12),
      );
      if (needed < lockedTabMinHeight) {
        setLockedTabMinHeight(needed);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [lockedTabMinHeight]);

  const handleRunQuickAbDemo = useCallback(() => {
    const rushed = getSampleById('rushed-pitch');
    if (!rushed) return;
    setTakeA(null);
    setTakeB(null);
    quickDemoStepRef.current = 'capturing-a';
    setQuickDemoStep('capturing-a');
    void loadSample(rushed, true);
  }, [loadSample]);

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

  // P1-1: Throttle root React currentTimeSec sync to ~15Hz (or immediate active-word transitions).
  // Meanwhile DawTimelineCanvas composites the playhead at full native 60fps directly from audioRef.
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    lastUiSyncMsRef.current = 0;
    const tick = (now: number) => {
      const audio = audioRef.current;
      if (audio) {
        const t = audio.currentTime;
        const activeWord = latestCadenceRef.current
          ? findWordAtTime(latestCadenceRef.current.words, t)
          : null;
        const activeWordIdx = activeWord ? activeWord.index : -1;
        const crossedWordBoundary = activeWordIdx !== lastActiveWordIdxRef.current;

        if (crossedWordBoundary || now - lastUiSyncMsRef.current >= 66) {
          lastUiSyncMsRef.current = now;
          lastActiveWordIdxRef.current = activeWordIdx;
          setCurrentTimeSec(t);
        }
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
      setCurrentTimeSec(audio.currentTime);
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

  const handleAuditionMoment = useCallback(
    (startSec: number, rate: 0.75 | 1) => {
      setPlaybackRate(rate);
      if (audioRef.current) {
        audioRef.current.playbackRate = rate;
      }
      handleSeek(startSec, true);
    },
    [handleSeek],
  );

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
          label: 'Transcript & Script',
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
          label: 'Failure Lab',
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
    <div className="min-h-screen text-[#141518] studio-backdrop flex flex-col">
      <HeaderBar
        jobState={jobState}
        activeBackend={activeBackend}
        fallbackReason={fallbackReason}
        isDecoding={isDecoding}
        isRecording={mic.isRecording}
        recordingElapsedSec={mic.elapsedSec}
        vuLevel={mic.vuLevel}
        onRetryWhisper={() => handleRetryWhisper()}
        onToggleRecording={handleToggleRecording}
        onUploadFile={(file) => void handleUploadFile(file)}
      />

      <main className="mx-auto w-full max-w-[1440px] px-4 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5 flex-1">
        {/* Hidden real HTML5 audio element for synchronized playback */}
        <audio
          ref={audioRef}
          src={playbackUrl ?? undefined}
          preload="auto"
          onEnded={() => {
            setIsPlaying(false);
            if (dsp) setCurrentTimeSec(dsp.durationSec);
          }}
          onPause={() => {
            setIsPlaying(false);
            if (audioRef.current) setCurrentTimeSec(audioRef.current.currentTime);
          }}
          onPlay={() => setIsPlaying(true)}
        />

        <SampleBar
          samples={BUILT_IN_SAMPLES}
          currentSource={source}
          isRecording={mic.isRecording}
          micError={mic.error}
          onSelectSample={(sample) => void loadSample(sample)}
        />

        {decodeError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-[#F5C2B2] bg-[#FFF1EC] px-4 py-3 text-sm text-[#B92B0C]"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{decodeError}</span>
          </div>
        )}

        <DawTimelineCanvas
          audioRef={audioRef}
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

        <TelemetryCards
          dsp={dsp}
          cadence={cadence}
          jobState={jobState}
          onSeek={handleSeek}
        />

        {/* Bottom diagnostic workspace powered by Radix Tabs + zero-bounce height stabilization */}
        <section aria-label="Diagnostic analysis workspace">
          <Tabs
            value={activeTab}
            onValueChange={handleWorkspaceTabChange}
            className="space-y-3.5"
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
                        className={`h-4 w-4 ${selected ? 'text-[#0F9D78]' : 'text-[#636976]'}`}
                        aria-hidden="true"
                      />
                      <span>{tab.label}</span>
                    </span>
                    {tab.badge && <Badge tone={tab.tone}>{tab.badge}</Badge>}
                  </TabsTrigger>
                );
              })}
            </TabsList>

            <div
              ref={workspaceBodyRef}
              className="min-h-[var(--tab-lock-h,0px)] md:min-h-[max(560px,var(--tab-lock-h,0px))] [overflow-anchor:none]"
              style={
                lockedTabMinHeight > 0
                  ? ({ '--tab-lock-h': `${lockedTabMinHeight}px` } as CSSProperties)
                  : undefined
              }
            >
              {activeTab === 'transcript' && (
                <TabsContent value="transcript" forceMount>
                  <motion.div
                    key="transcript"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={snappySpring}
                  >
                    <TranscriptPanel
                      source={source}
                      dsp={dsp}
                      cadence={cadence}
                      jobState={jobState}
                      activeBackend={activeBackend}
                      currentTimeSec={currentTimeSec}
                      onSeek={handleSeek}
                      onAuditionMoment={handleAuditionMoment}
                    />
                  </motion.div>
                </TabsContent>
              )}

              {activeTab === 'compare' && (
                <TabsContent value="compare" forceMount>
                  <motion.div
                    key="compare"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={snappySpring}
                  >
                    <ComparePanel
                      canSaveCurrent={canSaveCurrent}
                      currentTitle={source?.title ?? null}
                      takeA={takeA}
                      takeB={takeB}
                      isRecording={mic.isRecording}
                      quickDemoStep={quickDemoStep}
                      onRunQuickDemo={handleRunQuickAbDemo}
                      onSaveTakeA={handleSaveTakeA}
                      onSaveTakeB={handleSaveTakeB}
                      onSwapTakes={handleSwapTakes}
                      onClearTakes={() => {
                        cancelQuickDemo();
                        setTakeA(null);
                        setTakeB(null);
                      }}
                    />
                  </motion.div>
                </TabsContent>
              )}

              {activeTab === 'failure-lab' && (
                <TabsContent value="failure-lab" forceMount>
                  <motion.div
                    key="failure-lab"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={snappySpring}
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
            </div>
          </Tabs>
        </section>
      </main>

      <footer className="border-t border-[#E5E2D9] bg-[#F5F4EF] mt-10">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#636976]">
          <span>CadenceLab · Zero-upload browser-local speech &amp; pitch studio</span>
          <span className="font-mono-tabular text-[11px]">
            Xenova/whisper-tiny.en (Transformers.js) · Web Audio DSP
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
