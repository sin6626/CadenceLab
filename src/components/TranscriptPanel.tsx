import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Copy, Download, FileCode2, FileText, Pin, Columns2 } from 'lucide-react';
import type {
  AudioSource,
  CadenceAnalysis,
  DspAnalysis,
  WhisperBackend,
  WhisperJobState,
} from '../types';
import {
  formatJsonReport,
  formatMarkdownReport,
  formatTime,
} from '../lib/analysis/cadence';
import { Button, Card, Tooltip } from './ui';
import { panelMotionVariants, snappySpring } from '../lib/motion';

interface TranscriptPanelProps {
  readonly source: AudioSource | null;
  readonly dsp: DspAnalysis | null;
  readonly cadence: CadenceAnalysis | null;
  readonly jobState: WhisperJobState;
  readonly activeBackend: WhisperBackend | null;
  readonly currentTimeSec: number;
  readonly onSeek: (sec: number, autoPlay?: boolean) => void;
}

type TranscriptViewMode = 'split' | 'original' | 'tightened';

const VIEW_MODES: readonly { readonly id: TranscriptViewMode; readonly label: string }[] = [
  { id: 'split', label: 'Split View' },
  { id: 'original', label: 'Original' },
  { id: 'tightened', label: 'Tightened' },
];

function triggerFileDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function TranscriptPanel({
  source,
  dsp,
  cadence,
  jobState,
  activeBackend,
  currentTimeSec,
  onSeek,
}: TranscriptPanelProps) {
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<TranscriptViewMode>('split');

  const handleCopyScript = async () => {
    if (!cadence?.tightened.script) return;
    try {
      await navigator.clipboard.writeText(cadence.tightened.script);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleExportMarkdown = () => {
    if (!source || !dsp || !cadence) return;
    const inferenceMs = jobState.status === 'ready' ? jobState.inferenceMs : undefined;
    const md = formatMarkdownReport({
      source,
      dsp,
      cadence,
      backend: activeBackend ?? undefined,
      inferenceMs,
    });
    const slug = source.title.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
    triggerFileDownload(`cadencelab-${slug}.md`, md, 'text/markdown;charset=utf-8');
  };

  const handleExportJson = () => {
    if (!source || !dsp || !cadence) return;
    const inferenceMs = jobState.status === 'ready' ? jobState.inferenceMs : undefined;
    const json = formatJsonReport({
      source,
      dsp,
      cadence,
      backend: activeBackend ?? undefined,
      inferenceMs,
    });
    const slug = source.title.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
    triggerFileDownload(`cadencelab-${slug}.json`, json, 'application/json;charset=utf-8');
  };

  if (!cadence) {
    return (
      <Card variant="elevated" className="p-8 text-center space-y-2">
        <p className="text-sm font-medium text-[#E2E8F0]">
          {jobState.status === 'loading-model' || jobState.status === 'transcribing'
            ? 'Running on-device Whisper alignment...'
            : 'No word-level transcript yet'}
        </p>
        <p className="text-xs text-[#64748B] max-w-md mx-auto">
          Word-synced diagnostics, clickable filler jump pins, and the tightened delivery script
          appear here as soon as local Whisper finishes.
        </p>
      </Card>
    );
  }

  const showOriginal = viewMode === 'split' || viewMode === 'original';
  const showTightened = viewMode === 'split' || viewMode === 'tightened';

  return (
    <div className="space-y-3.5">
      {/* Clean view mode segmented switch */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs text-[#94A3B8]">
          <Columns2 className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
          <span className="font-medium">Script layout</span>
        </div>

        <div
          className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#0C0F16] p-0.5"
          role="group"
          aria-label="Transcript view layout"
        >
          {VIEW_MODES.map((mode) => {
            const active = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                aria-pressed={active}
                onClick={() => setViewMode(mode.id)}
                className={`relative px-2.5 py-1 text-xs rounded-md transition-colors ${
                  active ? 'text-[#F4F7FB] font-medium' : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="transcript-view-pill"
                    transition={snappySpring}
                    className="absolute inset-0 rounded-md bg-[#161E2C] border border-white/[0.11]"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{mode.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={viewMode}
          variants={panelMotionVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={snappySpring}
          className={`grid grid-cols-1 gap-4 ${viewMode === 'split' ? 'lg:grid-cols-2' : ''}`}
        >
          {/* Left column: Word-synced diagnostic transcript */}
          {showOriginal && (
            <Card variant="elevated" className="p-4 sm:p-5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-[#F4F7FB]">
                    Word-Synced Transcript
                  </h3>
                </div>
                <span className="text-xs text-[#94A3B8]">
                  <span className="font-mono-tabular text-[#E2E8F0]">{cadence.words.length}</span>{' '}
                  words · click any word to seek
                </span>
              </div>

              {/* Quick filler jump strip */}
              {cadence.fillers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/[0.06] bg-[#0B0E15] p-2.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#94A3B8] mr-1">
                    <Pin className="h-3 w-3 text-[#FB7185]" aria-hidden="true" />
                    Filler jumps:
                  </span>
                  {cadence.fillers.map((filler) => (
                    <Tooltip
                      key={filler.id}
                      content={`Jump to -0.8s before "${filler.phrase}" (${formatTime(filler.startSec)})`}
                    >
                      <Button
                        variant="danger"
                        size="xs"
                        onClick={() => onSeek(Math.max(0, filler.startSec - 0.8), true)}
                        className="h-6 rounded-full px-2.5 text-[11px]"
                      >
                        <span>{filler.phrase}</span>
                        <span className="font-mono-tabular opacity-80">
                          @{formatTime(filler.startSec)}
                        </span>
                      </Button>
                    </Tooltip>
                  ))}
                </div>
              )}

              {/* Word tokens */}
              <div className="text-[15px] leading-8 text-[#CBD5E1] flex flex-wrap gap-x-1 gap-y-1.5 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1">
                {cadence.words.map((word) => {
                  const isActive =
                    currentTimeSec >= word.startSec && currentTimeSec <= word.endSec + 0.08;
                  const isRushed = word.paceZone === 'rush';
                  const isFast = word.paceZone === 'fast';

                  let tokenClass =
                    'rounded-md px-1.5 py-0.5 transition-colors hover:bg-white/[0.08] text-[#E2E8F0]';
                  if (isActive) {
                    tokenClass =
                      'rounded-md px-1.5 py-0.5 bg-[#34D399] text-[#05130E] font-semibold shadow-[0_0_12px_rgba(52,211,153,0.4)]';
                  } else if (word.isFiller) {
                    tokenClass =
                      'rounded-md px-1.5 py-0.5 bg-[#FB7185]/16 text-[#FDA4AF] border-b border-[#FB7185]/70 hover:bg-[#FB7185]/28';
                  } else if (isRushed) {
                    tokenClass =
                      'rounded-md px-1.5 py-0.5 bg-[#F59E0B]/14 text-[#FCD34D] border-b border-[#F59E0B]/60 hover:bg-[#F59E0B]/24';
                  } else if (isFast) {
                    tokenClass =
                      'rounded-md px-1.5 py-0.5 border-b border-[#F59E0B]/30 text-[#E2E8F0] hover:bg-white/[0.08]';
                  }

                  return (
                    <button
                      key={word.index}
                      type="button"
                      onClick={() => onSeek(word.startSec, true)}
                      title={`${formatTime(word.startSec)} – ${formatTime(word.endSec)} · ${word.paceZone.toUpperCase()}`}
                      className={tokenClass}
                    >
                      {word.text}
                    </button>
                  );
                })}
              </div>

              <div className="mt-auto pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-4 text-[11px] text-[#94A3B8]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#FB7185]" />
                  Filler phrase
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#F59E0B]" />
                  Rushed (&gt;190 WPM)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#34D399]" />
                  Active playhead word
                </span>
              </div>
            </Card>
          )}

          {/* Right column: Deterministic Tightened Delivery Script + Export */}
          {showTightened && (
            <Card variant="elevated" className="p-4 sm:p-5 flex flex-col gap-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#F4F7FB]">
                    Tightened Delivery Script
                  </h3>
                  <p className="text-xs text-[#94A3B8] mt-0.5">
                    Deterministic cleanup ·{' '}
                    <span className="font-mono-tabular text-[#E2E8F0]">
                      {cadence.tightened.removedFillers}
                    </span>{' '}
                    fillers stripped ·{' '}
                    <span className="font-mono-tabular text-[#E2E8F0]">
                      {cadence.tightened.insertedPauseCues}
                    </span>{' '}
                    breath cues
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Tooltip content="Copy tightened script with [PAUSE 0.8s] cues">
                    <Button variant="secondary" size="xs" onClick={handleCopyScript}>
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
                          Copy
                        </>
                      )}
                    </Button>
                  </Tooltip>
                  <Tooltip content="Download full diagnostic report as Markdown">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={handleExportMarkdown}
                      className="font-mono-tabular"
                    >
                      <Download className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
                      .md
                    </Button>
                  </Tooltip>
                  <Tooltip content="Download structured telemetry and transcript as JSON">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={handleExportJson}
                      className="font-mono-tabular"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
                      .json
                    </Button>
                  </Tooltip>
                </div>
              </div>

              <div className="space-y-3 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1">
                {cadence.tightened.beats.map((beat, idx) => (
                  <div key={idx} className="space-y-2.5">
                    <p className="rounded-xl border border-white/[0.06] bg-[#0B0E15] px-4 py-3 text-sm leading-relaxed text-[#E2E8F0]">
                      {beat}
                    </p>
                    {idx < cadence.tightened.beats.length - 1 && (
                      <div className="flex items-center gap-2.5 px-2">
                        <span className="h-px flex-1 bg-white/[0.06]" />
                        <span className="font-mono-tabular text-[10px] font-medium tracking-wider text-[#34D399]">
                          [PAUSE 0.8s]
                        </span>
                        <span className="h-px flex-1 bg-white/[0.06]" />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <p className="mt-auto pt-3 border-t border-white/[0.06] text-[11px] text-[#64748B]">
                No cloud LLM rewriting. Beats are formatted deterministically from your real
                transcript so technical terminology stays intact.
              </p>
            </Card>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
