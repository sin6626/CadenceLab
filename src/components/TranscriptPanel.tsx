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
import { panelMotionVariants, smoothSpring, snappySpring } from '../lib/motion';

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
      <Card variant="elevated" className="p-6 text-center space-y-2">
        <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#94A3B8]">
          {jobState.status === 'loading-model' || jobState.status === 'transcribing'
            ? 'Stage 2 Local Whisper Alignment Running...'
            : 'No Word-Level Transcript Yet'}
        </p>
        <p className="text-sm text-[#64748B]">
          Word-synced diagnostics, filler jump pins, and the tightened delivery script populate here
          as soon as local Whisper completes.
        </p>
      </Card>
    );
  }

  const showOriginal = viewMode === 'split' || viewMode === 'original';
  const showTightened = viewMode === 'split' || viewMode === 'tightened';

  return (
    <div className="space-y-3">
      {/* Spring-animated view mode segmented control */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
          <Columns2 className="h-3.5 w-3.5 text-[#4CC9F0]" aria-hidden="true" />
          <span className="font-mono-tabular text-[11px] uppercase tracking-wider">
            Script Layout
          </span>
        </div>

        <div
          className="inline-flex items-center rounded-md border border-[#232B36] bg-[#0D1016] p-0.5"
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
                className={`relative px-2.5 py-1 font-mono-tabular text-[11px] rounded transition-colors ${
                  active ? 'text-[#F8FAFC] font-semibold' : 'text-[#64748B] hover:text-[#CBD5E1]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="transcript-view-pill"
                    transition={snappySpring}
                    className="absolute inset-0 rounded bg-[#1A222D] border border-[#334155]"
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
          transition={smoothSpring}
          className={`grid grid-cols-1 gap-4 ${viewMode === 'split' ? 'lg:grid-cols-2' : ''}`}
        >
          {/* Left column: Word-synced diagnostic transcript */}
          {showOriginal && (
            <Card variant="elevated" className="p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232B36] pb-2.5">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#4CC9F0]" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                    Word-Synced Diagnostic Transcript
                  </h3>
                </div>
                <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
                  {cadence.words.length} words · click any word to seek
                </span>
              </div>

              {/* Quick filler jump strip */}
              {cadence.fillers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#232B36] bg-[#0B0E14] p-2">
                  <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mr-1">
                    <Pin className="h-3 w-3 text-[#FF5A67]" aria-hidden="true" />
                    Jump to filler:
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
                        className="h-6 px-2 font-mono-tabular text-[11px]"
                      >
                        {filler.phrase} @{formatTime(filler.startSec)}
                      </Button>
                    </Tooltip>
                  ))}
                </div>
              )}

              {/* Word tokens: flow naturally on mobile without mid-line clipping */}
              <div className="text-[15px] leading-8 text-[#CBD5E1] flex flex-wrap gap-x-1 gap-y-1 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1">
                {cadence.words.map((word) => {
                  const isActive =
                    currentTimeSec >= word.startSec && currentTimeSec <= word.endSec + 0.08;
                  const isRushed = word.paceZone === 'rush';
                  const isFast = word.paceZone === 'fast';

                  let tokenClass =
                    'rounded px-1 py-0.5 transition-colors hover:bg-[#232B36] text-[#E2E8F0]';
                  if (isActive) {
                    tokenClass = 'rounded px-1 py-0.5 bg-[#2EE6A6] text-[#081012] font-semibold';
                  } else if (word.isFiller) {
                    tokenClass =
                      'rounded px-1 py-0.5 bg-[#FF5A67]/18 text-[#FF808A] border-b border-[#FF5A67] hover:bg-[#FF5A67]/30';
                  } else if (isRushed) {
                    tokenClass =
                      'rounded px-1 py-0.5 bg-[#F5A623]/14 text-[#F8C268] border-b border-[#F5A623]/70 hover:bg-[#F5A623]/25';
                  } else if (isFast) {
                    tokenClass =
                      'rounded px-1 py-0.5 border-b border-[#F5A623]/35 text-[#E2E8F0] hover:bg-[#232B36]';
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

              <div className="mt-auto pt-2 border-t border-[#232B36] flex flex-wrap items-center gap-4 text-[11px] font-mono-tabular text-[#94A3B8]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#FF5A67]/40 border border-[#FF5A67]" />
                  Filler phrase
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#F5A623]/30 border border-[#F5A623]" />
                  Rushed (&gt;190 WPM)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#2EE6A6]" />
                  Active playhead word
                </span>
              </div>
            </Card>
          )}

          {/* Right column: Deterministic Tightened Delivery Script + Export */}
          {showTightened && (
            <Card variant="elevated" className="p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232B36] pb-2.5">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                    Tightened Delivery Script
                  </h3>
                  <p className="font-mono-tabular text-[11px] text-[#94A3B8]">
                    Deterministic cleanup · {cadence.tightened.removedFillers} fillers stripped ·{' '}
                    {cadence.tightened.insertedPauseCues} breath cues
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Tooltip content="Copy tightened script with [PAUSE 0.8s] cues">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={handleCopyScript}
                      className="font-mono-tabular"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[#2EE6A6]" aria-hidden="true" />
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

              <div className="space-y-2.5 lg:max-h-[420px] lg:overflow-y-auto lg:pr-1">
                {cadence.tightened.beats.map((beat, idx) => (
                  <div key={idx} className="space-y-2">
                    <p className="rounded-md border border-[#232B36] bg-[#0B0E14] px-3 py-2.5 text-sm leading-relaxed text-[#E2E8F0]">
                      {beat}
                    </p>
                    {idx < cadence.tightened.beats.length - 1 && (
                      <div className="flex items-center gap-2 px-1">
                        <span className="h-px flex-1 bg-[#232B36]" />
                        <span className="font-mono-tabular text-[10px] font-semibold tracking-wider text-[#2EE6A6]">
                          [PAUSE 0.8s]
                        </span>
                        <span className="h-px flex-1 bg-[#232B36]" />
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <p className="mt-auto pt-2 border-t border-[#232B36] text-[11px] text-[#64748B]">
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
