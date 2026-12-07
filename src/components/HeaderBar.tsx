import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Cpu,
  HardDrive,
  Keyboard,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { WhisperBackend, WhisperJobState } from '../types';
import { Badge, Button, Dialog, Tooltip } from './ui';
import { snappySpring } from '../lib/motion';

interface HeaderBarProps {
  readonly jobState: WhisperJobState;
  readonly activeBackend: WhisperBackend | null;
  readonly fallbackReason?: string;
  readonly onRetryWhisper: () => void;
}

export function HeaderBar({
  jobState,
  activeBackend,
  fallbackReason,
  onRetryWhisper,
}: HeaderBarProps) {
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const backendLabel =
    activeBackend === 'webgpu' ? 'WebGPU' : activeBackend === 'wasm' ? 'WASM q8' : 'Auto';

  return (
    <header className="sticky top-0 z-30 border-b border-[#232B36] bg-[#0B0E14]/92 backdrop-blur-md">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Brand mark */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative h-9 w-9 rounded-lg border border-[#2EE6A6]/40 bg-[#121820] shadow-[inset_0_1px_0_rgba(46,230,166,0.2)] flex items-center justify-center shrink-0">
            <Activity className="h-5 w-5 text-[#2EE6A6]" aria-hidden="true" />
            <span
              className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#2EE6A6] ring-2 ring-[#0B0E14]"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F8FAFC] truncate">
                CadenceLab
              </h1>
              <Badge tone="neutral">v1.0</Badge>
            </div>
            <p className="text-[11px] sm:text-xs text-[#94A3B8] leading-snug">
              Browser-local AI speech &amp; pitch diagnostic workstation
            </p>
          </div>
        </div>

        {/* Status controls */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Privacy & Architecture Inspector Dialog */}
          <Dialog
            open={inspectorOpen}
            onOpenChange={setInspectorOpen}
            title="Local AI Runtime & Privacy Inspector"
            description="Every sample, upload, and microphone take stays strictly inside this browser tab."
            trigger={
              <Button
                variant="surface"
                size="xs"
                className="font-mono-tabular text-[11px] h-8 px-2.5"
                aria-label="Open local privacy and architecture inspector"
              >
                <Lock className="h-3.5 w-3.5 text-[#2EE6A6]" aria-hidden="true" />
                <span className="text-[#E2E8F0]">100% LOCAL</span>
                <span className="hidden sm:inline text-[#64748B]">· INSPECT</span>
              </Button>
            }
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg border border-[#232B36] bg-[#0D1016] p-3 space-y-1">
                  <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-[#2EE6A6]">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Zero Audio Uploads
                  </div>
                  <p className="text-[#94A3B8] leading-relaxed">
                    Audio buffers decode through native Web Audio API and run Whisper inside a
                    browser Web Worker. No server endpoints or API keys exist.
                  </p>
                </div>

                <div className="rounded-lg border border-[#232B36] bg-[#0D1016] p-3 space-y-1">
                  <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-[#4CC9F0]">
                    <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                    Active Local Engine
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

              <div className="rounded-lg border border-[#232B36] bg-[#0D1016] p-3 space-y-2">
                <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider text-[#CBD5E1]">
                  <Keyboard className="h-3.5 w-3.5 text-[#F5A623]" aria-hidden="true" />
                  DAW Transport Shortcuts
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono-tabular text-[11px] text-[#94A3B8]">
                  <div className="flex items-center justify-between rounded bg-[#141A22] px-2.5 py-1.5">
                    <span>Play / Pause</span>
                    <kbd className="rounded border border-[#2E3846] bg-[#0B0E14] px-1.5 py-0.5 text-[#E2E8F0]">
                      Space
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between rounded bg-[#141A22] px-2.5 py-1.5">
                    <span>Seek ±2s</span>
                    <kbd className="rounded border border-[#2E3846] bg-[#0B0E14] px-1.5 py-0.5 text-[#E2E8F0]">
                      ← / →
                    </kbd>
                  </div>
                </div>
              </div>
            </div>
          </Dialog>

          {/* Animated Whisper worker status indicator */}
          <Tooltip
            content={
              jobState.status === 'ready'
                ? `Whisper tiny.en finished in ${Math.round(jobState.inferenceMs)} ms on ${backendLabel}.${fallbackReason ? ` (${fallbackReason})` : ''}`
                : 'Live status of the browser-local Transformers.js Whisper Web Worker.'
            }
          >
            <div
              className="inline-flex h-8 items-center gap-2 rounded-md border border-[#232B36] bg-[#11151C] px-2.5 text-[11px] font-mono-tabular overflow-hidden"
              role="status"
              aria-live="polite"
            >
              <AnimatePresence mode="wait" initial={false}>
                {jobState.status === 'idle' && (
                  <motion.span
                    key="idle"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={snappySpring}
                    className="inline-flex items-center gap-1.5 text-[#94A3B8]"
                  >
                    <span className="h-2 w-2 rounded-full bg-[#64748B]" aria-hidden="true" />
                    WHISPER IDLE
                  </motion.span>
                )}

                {jobState.status === 'loading-model' && (
                  <motion.span
                    key="loading"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={snappySpring}
                    className="inline-flex items-center gap-1.5 text-[#F5A623]"
                  >
                    <span
                      className="h-2 w-2 rounded-full bg-[#F5A623] animate-pulse"
                      aria-hidden="true"
                    />
                    LOADING {jobState.backend.toUpperCase()} {jobState.progressPct}%
                  </motion.span>
                )}

                {jobState.status === 'transcribing' && (
                  <motion.span
                    key="transcribing"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={snappySpring}
                    className="inline-flex items-center gap-1.5 text-[#4CC9F0]"
                  >
                    <Cpu className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                    TRANSCRIBING ({jobState.backend.toUpperCase()})
                  </motion.span>
                )}

                {jobState.status === 'ready' && (
                  <motion.span
                    key="ready"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={snappySpring}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      className="h-2 w-2 rounded-full bg-[#2EE6A6] shadow-[0_0_8px_rgba(46,230,166,0.65)]"
                      aria-hidden="true"
                    />
                    <span className="text-[#2EE6A6] font-semibold">{backendLabel.toUpperCase()}</span>
                    <span className="text-[#94A3B8]">{Math.round(jobState.inferenceMs)}ms</span>
                  </motion.span>
                )}

                {jobState.status === 'error' && (
                  <motion.span
                    key="error"
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={snappySpring}
                    className="inline-flex items-center gap-1.5 text-[#FF5A67]"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AI ERROR</span>
                    <Button
                      variant="danger"
                      size="xs"
                      onClick={onRetryWhisper}
                      className="h-5 px-1.5 text-[10px]"
                    >
                      <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
                      Retry
                    </Button>
                  </motion.span>
                )}
              </AnimatePresence>
            </div>
          </Tooltip>

          {/* Compact keyboard hint */}
          <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#64748B] pl-1">
            <kbd className="rounded border border-[#232B36] bg-[#11151C] px-1.5 py-0.5 text-[#94A3B8]">
              Space
            </kbd>
            <span>Play</span>
            <kbd className="ml-1 rounded border border-[#232B36] bg-[#11151C] px-1.5 py-0.5 text-[#94A3B8]">
              ←/→
            </kbd>
            <span>±2s</span>
          </div>
        </div>
      </div>
    </header>
  );
}
