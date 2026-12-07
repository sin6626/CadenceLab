import { Activity, Cpu, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import type { WhisperBackend, WhisperJobState } from '../types';

interface HeaderBarProps {
  readonly jobState: WhisperJobState;
  readonly activeBackend: WhisperBackend | null;
  readonly onRetryWhisper: () => void;
}

export function HeaderBar({ jobState, activeBackend, onRetryWhisper }: HeaderBarProps) {
  const backendLabel = activeBackend === 'webgpu' ? 'WebGPU' : activeBackend === 'wasm' ? 'WASM q8' : 'Auto';

  return (
    <header className="border-b border-[#232A34] bg-[#0E1116]/95 backdrop-blur-sm sticky top-0 z-30">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-9 w-9 rounded-md border border-[#2EE6A6]/40 bg-[#13171D] flex items-center justify-center shrink-0">
            <Activity className="h-5 w-5 text-[#2EE6A6]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-[#F1F5F9] truncate">
                CadenceLab
              </h1>
              <span className="font-mono-tabular text-[10px] font-semibold uppercase tracking-widest px-1.5 py-0.5 rounded bg-[#181E26] border border-[#232A34] text-[#94A3B8]">
                v1.0
              </span>
            </div>
            <p className="text-xs text-[#94A3B8] truncate">
              Browser-local AI speech &amp; pitch diagnostic workstation
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Privacy indicator */}
          <div
            className="inline-flex items-center gap-1.5 rounded-md border border-[#232A34] bg-[#13171D] px-2.5 py-1.5 text-[11px] font-mono-tabular text-[#94A3B8]"
            title="All audio decoding, DSP, and Whisper inference execute locally inside your browser tab."
          >
            <Lock className="h-3.5 w-3.5 text-[#2EE6A6]" aria-hidden="true" />
            <span className="text-[#E2E8F0]">100% LOCAL</span>
            <span className="hidden sm:inline text-[#64748B]">· ZERO UPLOAD</span>
          </div>

          {/* Model status indicator */}
          <div
            className="inline-flex items-center gap-2 rounded-md border border-[#232A34] bg-[#13171D] px-2.5 py-1.5 text-[11px] font-mono-tabular"
            role="status"
            aria-live="polite"
          >
            {jobState.status === 'idle' && (
              <>
                <span className="h-2 w-2 rounded-full bg-[#64748B]" aria-hidden="true" />
                <span className="text-[#94A3B8]">WHISPER IDLE</span>
              </>
            )}

            {jobState.status === 'loading-model' && (
              <>
                <span className="h-2 w-2 rounded-full bg-[#F5A623] animate-pulse" aria-hidden="true" />
                <span className="text-[#F5A623]">
                  LOADING {jobState.backend.toUpperCase()} {jobState.progressPct}%
                </span>
              </>
            )}

            {jobState.status === 'transcribing' && (
              <>
                <Cpu className="h-3.5 w-3.5 text-[#4CC9F0] animate-pulse" aria-hidden="true" />
                <span className="text-[#4CC9F0]">
                  TRANSCRIBING ({jobState.backend.toUpperCase()})
                </span>
              </>
            )}

            {jobState.status === 'ready' && (
              <>
                <span className="h-2 w-2 rounded-full bg-[#2EE6A6]" aria-hidden="true" />
                <span className="text-[#2EE6A6]">{backendLabel.toUpperCase()}</span>
                <span className="text-[#94A3B8]">{Math.round(jobState.inferenceMs)}ms</span>
              </>
            )}

            {jobState.status === 'error' && (
              <>
                <ShieldAlert className="h-3.5 w-3.5 text-[#FF5A67]" aria-hidden="true" />
                <span className="text-[#FF5A67]">AI ERROR</span>
                <button
                  type="button"
                  onClick={onRetryWhisper}
                  className="ml-1 inline-flex items-center gap-1 rounded bg-[#FF5A67]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#FF5A67] hover:bg-[#FF5A67]/25 transition-colors"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Retry
                </button>
              </>
            )}
          </div>

          <div className="hidden lg:flex items-center gap-1.5 text-[11px] font-mono-tabular text-[#64748B] pl-1">
            <kbd className="rounded border border-[#232A34] bg-[#13171D] px-1.5 py-0.5 text-[#94A3B8]">
              Space
            </kbd>
            <span>Play</span>
            <kbd className="ml-1 rounded border border-[#232A34] bg-[#13171D] px-1.5 py-0.5 text-[#94A3B8]">
              ←/→
            </kbd>
            <span>±2s</span>
          </div>
        </div>
      </div>
    </header>
  );
}
