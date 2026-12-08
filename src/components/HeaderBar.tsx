import { useRef, useState, type ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Cpu,
  HardDrive,
  Keyboard,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Square,
  Upload,
} from 'lucide-react';
import type { WhisperBackend, WhisperJobState } from '../types';
import { formatTime } from '../lib/analysis/cadence';
import { Button, Dialog, Tooltip } from './ui';
import { snappySpring } from '../lib/motion';

interface HeaderBarProps {
  readonly jobState: WhisperJobState;
  readonly activeBackend: WhisperBackend | null;
  readonly fallbackReason?: string;
  readonly isDecoding: boolean;
  readonly isRecording: boolean;
  readonly recordingElapsedSec: number;
  readonly vuLevel: number;
  readonly onRetryWhisper: () => void;
  readonly onToggleRecording: () => void;
  readonly onUploadFile: (file: File) => void;
}

const LED_COUNT = 8;

export function HeaderBar({
  jobState,
  activeBackend,
  fallbackReason,
  isDecoding,
  isRecording,
  recordingElapsedSec,
  vuLevel,
  onRetryWhisper,
  onToggleRecording,
  onUploadFile,
}: HeaderBarProps) {
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const backendLabel =
    activeBackend === 'webgpu' ? 'WebGPU' : activeBackend === 'wasm' ? 'WASM q8' : 'Auto';

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    event.target.value = '';
  };

  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E2D9] bg-[#F5F4EF]/88 backdrop-blur-xl">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3">
        {/* Crisp brand mark (/icon-512.png) + clean architectural wordmark */}
        <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative h-8.5 w-8.5 shrink-0 rounded-[10px] ring-1 ring-[#141518]/14 shadow-[0_2px_10px_rgba(20,21,24,0.14)] overflow-hidden bg-[#0B0E14]">
              <img
                src="/icon-512.png"
                alt="CadenceLab"
                width={34}
                height={34}
                className="h-full w-full object-contain"
              />
            </div>
            <span className="font-display text-[17px] sm:text-[18px] font-bold tracking-[-0.025em] text-[#141518] truncate">
              CadenceLab
            </span>
          </div>
        </div>

        {/* Right cluster: Local Status Pill (Privacy Inspector) + Upload + Tactile Record Mic */}
        <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2">
          <Dialog
            open={inspectorOpen}
            onOpenChange={setInspectorOpen}
            title="Local AI Runtime & Privacy Inspector"
            description="Every sample, upload, and microphone take stays strictly inside this browser tab."
            trigger={
              <Button
                variant="secondary"
                size="sm"
                className="h-8 sm:h-8.5 rounded-full px-2.5 sm:px-3 text-[11px] sm:text-xs font-medium"
                aria-label="Inspect local AI runtime and zero-upload privacy"
                data-testid="privacy-status-pill"
              >
                <AnimatePresence mode="wait" initial={false}>
                  {jobState.status === 'idle' && (
                    <motion.span
                      key="idle"
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={snappySpring}
                      className="inline-flex items-center gap-1.5 text-[#525866]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#9CA2AF]" aria-hidden="true" />
                      <span>Local · Idle</span>
                    </motion.span>
                  )}

                  {jobState.status === 'loading-model' && (
                    <motion.span
                      key="loading"
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={snappySpring}
                      className="inline-flex items-center gap-1.5 text-[#A14B08]"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[#D97706] animate-pulse"
                        aria-hidden="true"
                      />
                      <span>Local · Loading</span>
                      <span className="font-mono-tabular text-[11px] font-semibold text-[#B45309]">
                        {jobState.progressPct}%
                      </span>
                    </motion.span>
                  )}

                  {jobState.status === 'transcribing' && (
                    <motion.span
                      key="transcribing"
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={snappySpring}
                      className="inline-flex items-center gap-1.5 text-[#1D4ED8]"
                    >
                      <Cpu className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                      <span>Local · Analyzing</span>
                    </motion.span>
                  )}

                  {jobState.status === 'ready' && (
                    <motion.span
                      key="ready"
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={snappySpring}
                      className="inline-flex items-center gap-1.5"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[#0F9D78] shadow-[0_0_6px_rgba(15,157,120,0.65)]"
                        aria-hidden="true"
                      />
                      <span className="text-[#141518] font-medium">Local · {backendLabel}</span>
                      <span className="hidden sm:inline font-mono-tabular text-[11px] text-[#636976]">
                        {Math.round(jobState.inferenceMs)}ms
                      </span>
                    </motion.span>
                  )}

                  {jobState.status === 'error' && (
                    <motion.span
                      key="error"
                      initial={{ opacity: 0, y: 3 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -3 }}
                      transition={snappySpring}
                      className="inline-flex items-center gap-1.5 text-[#B92B0C]"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Local · Error</span>
                    </motion.span>
                  )}
                </AnimatePresence>
              </Button>
            }
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#E8E5DC] bg-[#FAF9F5] p-3.5 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#06694E]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#0F9D78]" aria-hidden="true" />
                    Zero audio uploads
                  </div>
                  <p className="text-[#4B505B] leading-relaxed">
                    Audio buffers decode through native Web Audio API and run Whisper inside a
                    browser Web Worker. No server endpoints or API keys exist.
                  </p>
                </div>

                <div className="rounded-xl border border-[#E8E5DC] bg-[#FAF9F5] p-3.5 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8]">
                    <HardDrive className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                    Active local engine
                  </div>
                  <p className="font-mono-tabular font-medium text-[#141518]">
                    Xenova/whisper-tiny.en ({backendLabel})
                  </p>
                  <p className="text-[#4B505B] leading-relaxed">
                    Weights cache in browser Cache API after first load for instant offline reruns.
                    {fallbackReason ? ` Fallback note: ${fallbackReason}.` : ''}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E8E5DC] bg-[#FAF9F5] p-3.5 space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#141518]">
                  <Keyboard className="h-3.5 w-3.5 text-[#D97706]" aria-hidden="true" />
                  Transport shortcuts
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-[#4B505B]">
                  <div className="flex items-center justify-between rounded-lg bg-white border border-[#E5E2D9] px-3 py-2">
                    <span>Play / Pause</span>
                    <kbd className="font-mono-tabular text-[11px] rounded border border-[#DDDAD0] bg-[#F5F4EF] px-1.5 py-0.5 text-[#141518] font-medium">
                      Space
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-white border border-[#E5E2D9] px-3 py-2">
                    <span>Seek ±2s</span>
                    <kbd className="font-mono-tabular text-[11px] rounded border border-[#DDDAD0] bg-[#F5F4EF] px-1.5 py-0.5 text-[#141518] font-medium">
                      ← / →
                    </kbd>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#636976] pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3 w-3 text-[#0F9D78]" aria-hidden="true" />
                  Verified zero outbound audio requests
                </span>
                {jobState.status === 'ready' && (
                  <span className="font-mono-tabular text-[#4B505B]">
                    Last run: {Math.round(jobState.inferenceMs)} ms
                  </span>
                )}
              </div>
            </div>
          </Dialog>

          {jobState.status === 'error' && (
            <Button variant="danger" size="sm" onClick={onRetryWhisper} className="h-8.5 rounded-full">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry AI
            </Button>
          )}

          {/* Tactile light Upload button */}
          <Tooltip content="Open a local .wav, .mp3, .m4a, .webm, or .ogg file with zero server upload.">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isDecoding || isRecording}
              className="h-8 sm:h-8.5 rounded-full px-2.5 sm:px-3.5 text-[11px] sm:text-xs"
            >
              <Upload className="h-3.5 w-3.5 text-[#4B505B]" aria-hidden="true" />
              Upload
            </Button>
          </Tooltip>

          {/* Signature hardware-tactile Record Mic button with Signal Vermilion LED */}
          <AnimatePresence mode="wait" initial={false}>
            {isRecording ? (
              <motion.div
                key="recording-hud"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={snappySpring}
                className="inline-flex items-center gap-2 rounded-full border border-[#F5C2B2] bg-[#FFF1EC] px-2 py-1 shadow-[0_2px_10px_rgba(229,72,31,0.12)]"
              >
                <Button
                  variant="danger"
                  size="xs"
                  onClick={onToggleRecording}
                  className="h-7 rounded-full bg-[#E5481F] text-white border-[#C73814] font-semibold hover:bg-[#C73814] hover:text-white"
                >
                  <Square className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                  Stop &amp; Analyze
                </Button>
                <span className="font-mono-tabular text-xs font-semibold text-[#B92B0C]">
                  {formatTime(recordingElapsedSec)}
                </span>
                <div
                  className="hidden sm:flex items-center gap-0.5 pr-1.5"
                  aria-label="Microphone level meter"
                >
                  {Array.from({ length: LED_COUNT }, (_, idx) => {
                    const threshold = (idx + 1) / LED_COUNT;
                    const lit = vuLevel >= threshold * 0.85;
                    const ledColor =
                      idx >= 6 ? 'bg-[#E5481F]' : idx >= 5 ? 'bg-[#D97706]' : 'bg-[#0F9D78]';
                    return (
                      <span
                        key={idx}
                        className={`h-3 w-1 rounded-[1px] transition-colors duration-75 ${
                          lit ? ledColor : 'bg-[#E5D7D0]'
                        }`}
                      />
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="record-idle"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={snappySpring}
              >
                <Tooltip content="Record live from your microphone. Runs 100% locally via Web Audio + Whisper.">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={onToggleRecording}
                    disabled={isDecoding}
                    className="h-8 sm:h-8.5 rounded-full px-3 sm:px-3.5 text-[11px] sm:text-xs gap-1.5 sm:gap-2"
                  >
                    <span
                      className="h-2 w-2 rounded-full bg-[#E5481F] shadow-[0_0_8px_rgba(229,72,31,0.9)]"
                      aria-hidden="true"
                    />
                    <span>Record Mic</span>
                  </Button>
                </Tooltip>
              </motion.div>
            )}
          </AnimatePresence>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload audio file"
          />
        </div>
      </div>
    </header>
  );
}
