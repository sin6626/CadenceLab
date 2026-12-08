import { useRef, useState, type ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Cpu,
  HardDrive,
  Keyboard,
  Lock,
  Mic,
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
    <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#080A0F]/84 backdrop-blur-xl">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
        {/* Brand mark using real transparent /icon-512.png */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative h-9 w-9 shrink-0 rounded-[10px] ring-1 ring-white/[0.10] shadow-[0_4px_16px_rgba(0,0,0,0.5),0_0_24px_rgba(52,211,153,0.12)] overflow-hidden bg-[#0B0E14]">
            <img
              src="/icon-512.png"
              alt="CadenceLab"
              width={36}
              height={36}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-[17px] sm:text-lg font-bold tracking-[-0.025em] text-[#F4F7FB] truncate">
                CadenceLab
              </h1>
              <span className="hidden sm:inline-flex items-center rounded-full border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-[#94A3B8]">
                Studio
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-[#94A3B8] leading-tight truncate">
              Browser-local AI speech &amp; pitch diagnostics
            </p>
          </div>
        </div>

        {/* Right cluster: Live clickable Local Status Pill (opens Privacy Inspector) + Record Mic + Upload */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Live On-Device Status Pill -> Radix Dialog Privacy & Runtime Inspector */}
          <Dialog
            open={inspectorOpen}
            onOpenChange={setInspectorOpen}
            title="Local AI Runtime & Privacy Inspector"
            description="Every sample, upload, and microphone take stays strictly inside this browser tab."
            trigger={
              <Button
                variant="surface"
                size="sm"
                className="h-8 rounded-full px-3 text-xs font-medium"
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
                      className="inline-flex items-center gap-1.5 text-[#94A3B8]"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-[#64748B]" aria-hidden="true" />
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
                      className="inline-flex items-center gap-1.5 text-[#FCD34D]"
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[#F59E0B] animate-pulse"
                        aria-hidden="true"
                      />
                      <span>Local · Loading</span>
                      <span className="font-mono-tabular text-[11px] text-[#F59E0B]">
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
                      className="inline-flex items-center gap-1.5 text-[#7DD3FC]"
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
                        className="h-1.5 w-1.5 rounded-full bg-[#34D399] shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                        aria-hidden="true"
                      />
                      <span className="text-[#E2E8F0]">Local · {backendLabel}</span>
                      <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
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
                      className="inline-flex items-center gap-1.5 text-[#FDA4AF]"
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
                <div className="rounded-xl border border-white/[0.07] bg-[#0C0F16] p-3.5 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6EE7B7]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Zero audio uploads
                  </div>
                  <p className="text-[#94A3B8] leading-relaxed">
                    Audio buffers decode through native Web Audio API and run Whisper inside a
                    browser Web Worker. No server endpoints or API keys exist.
                  </p>
                </div>

                <div className="rounded-xl border border-white/[0.07] bg-[#0C0F16] p-3.5 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7DD3FC]">
                    <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                    Active local engine
                  </div>
                  <p className="font-mono-tabular text-[#E2E8F0]">
                    Xenova/whisper-tiny.en ({backendLabel})
                  </p>
                  <p className="text-[#94A3B8] leading-relaxed">
                    Weights cache in browser Cache API after first load for instant offline reruns.
                    {fallbackReason ? ` Fallback note: ${fallbackReason}.` : ''}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-[#0C0F16] p-3.5 space-y-2.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#E2E8F0]">
                  <Keyboard className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                  Transport shortcuts
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs text-[#94A3B8]">
                  <div className="flex items-center justify-between rounded-lg bg-[#111620] border border-white/[0.05] px-3 py-2">
                    <span>Play / Pause</span>
                    <kbd className="font-mono-tabular text-[11px] rounded border border-white/[0.10] bg-[#080A0F] px-1.5 py-0.5 text-[#E2E8F0]">
                      Space
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-[#111620] border border-white/[0.05] px-3 py-2">
                    <span>Seek ±2s</span>
                    <kbd className="font-mono-tabular text-[11px] rounded border border-white/[0.10] bg-[#080A0F] px-1.5 py-0.5 text-[#E2E8F0]">
                      ← / →
                    </kbd>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#64748B] pt-1">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3 w-3 text-[#34D399]" aria-hidden="true" />
                  Verified zero outbound audio requests
                </span>
                {jobState.status === 'ready' && (
                  <span className="font-mono-tabular text-[#94A3B8]">
                    Last run: {Math.round(jobState.inferenceMs)} ms
                  </span>
                )}
              </div>
            </div>
          </Dialog>

          {jobState.status === 'error' && (
            <Button variant="danger" size="sm" onClick={onRetryWhisper} className="h-8">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Retry AI
            </Button>
          )}

          {/* Subtle divider on desktop */}
          <span className="hidden sm:block h-4 w-px bg-white/[0.08] mx-0.5" aria-hidden="true" />

          {/* Record Mic / Live Recording VU HUD */}
          <AnimatePresence mode="wait" initial={false}>
            {isRecording ? (
              <motion.div
                key="recording-hud"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={snappySpring}
                className="inline-flex items-center gap-2 rounded-lg border border-[#FB7185]/45 bg-[#FB7185]/12 px-2 py-1"
              >
                <Button
                  variant="danger"
                  size="xs"
                  onClick={onToggleRecording}
                  className="bg-[#FB7185] text-[#090B0F] border-[#FB7185] font-semibold hover:bg-[#FDA4AF] hover:text-[#090B0F]"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  Stop &amp; Analyze
                </Button>
                <span className="font-mono-tabular text-xs font-semibold text-[#FDA4AF]">
                  {formatTime(recordingElapsedSec)}
                </span>
                <div className="hidden sm:flex items-center gap-0.5 pr-1" aria-label="Microphone level meter">
                  {Array.from({ length: LED_COUNT }, (_, idx) => {
                    const threshold = (idx + 1) / LED_COUNT;
                    const lit = vuLevel >= threshold * 0.85;
                    const ledColor =
                      idx >= 6 ? 'bg-[#FB7185]' : idx >= 5 ? 'bg-[#F59E0B]' : 'bg-[#34D399]';
                    return (
                      <span
                        key={idx}
                        className={`h-3 w-1 rounded-[1px] transition-colors duration-75 ${
                          lit ? ledColor : 'bg-white/[0.10]'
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
                    className="h-8 px-3"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    Record Mic
                  </Button>
                </Tooltip>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Upload Audio button */}
          <Tooltip content="Open a local .wav, .mp3, .m4a, .webm, or .ogg file with zero server upload.">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isDecoding || isRecording}
              className="h-8 px-3"
            >
              <Upload className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
              Upload
            </Button>
          </Tooltip>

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
