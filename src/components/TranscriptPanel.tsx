import { useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText, Pin } from 'lucide-react';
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

interface TranscriptPanelProps {
  readonly source: AudioSource | null;
  readonly dsp: DspAnalysis | null;
  readonly cadence: CadenceAnalysis | null;
  readonly jobState: WhisperJobState;
  readonly activeBackend: WhisperBackend | null;
  readonly currentTimeSec: number;
  readonly onSeek: (sec: number, autoPlay?: boolean) => void;
}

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
      <div className="panel-elevated rounded-lg p-6 text-center space-y-2">
        <p className="font-mono-tabular text-xs uppercase tracking-wider text-[#94A3B8]">
          {jobState.status === 'loading-model' || jobState.status === 'transcribing'
            ? 'Stage 2 Local Whisper Alignment Running...'
            : 'No Word-Level Transcript Yet'}
        </p>
        <p className="text-sm text-[#64748B]">
          Word-synced diagnostics, filler jump pins, and the tightened delivery script populate here
          as soon as local Whisper completes.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {/* Left column: Word-synced diagnostic transcript */}
      <div className="panel-elevated rounded-lg p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232A34] pb-2.5">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[#4CC9F0]" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Word-Synced Diagnostic Transcript
            </h3>
          </div>
          <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
            {cadence.words.length} words · click any word to seek
          </span>
        </div>

        {/* Quick filler jump strip */}
        {cadence.fillers.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-[#232A34] bg-[#0E1116] p-2">
            <span className="inline-flex items-center gap-1 font-mono-tabular text-[10px] uppercase tracking-wider text-[#94A3B8] mr-1">
              <Pin className="h-3 w-3 text-[#FF5A67]" aria-hidden="true" />
              Jump to filler:
            </span>
            {cadence.fillers.map((filler) => (
              <button
                key={filler.id}
                type="button"
                onClick={() => onSeek(Math.max(0, filler.startSec - 0.8), true)}
                className="rounded border border-[#FF5A67]/40 bg-[#FF5A67]/12 px-2 py-0.5 font-mono-tabular text-[11px] text-[#FF5A67] hover:bg-[#FF5A67]/25 transition-colors"
              >
                {filler.phrase} @{formatTime(filler.startSec)}
              </button>
            ))}
          </div>
        )}

        {/* Word tokens */}
        <div className="text-[15px] leading-8 text-[#CBD5E1] flex flex-wrap gap-x-1 gap-y-1 max-h-[300px] overflow-y-auto pr-1">
          {cadence.words.map((word) => {
            const isActive = currentTimeSec >= word.startSec && currentTimeSec <= word.endSec + 0.08;
            const isRushed = word.paceZone === 'rush';
            const isFast = word.paceZone === 'fast';

            let tokenClass =
              'rounded px-1 py-0.5 transition-colors hover:bg-[#232A34] text-[#E2E8F0]';
            if (isActive) {
              tokenClass = 'rounded px-1 py-0.5 bg-[#2EE6A6] text-[#0B0D10] font-semibold';
            } else if (word.isFiller) {
              tokenClass =
                'rounded px-1 py-0.5 bg-[#FF5A67]/18 text-[#FF808A] border-b border-[#FF5A67] hover:bg-[#FF5A67]/30';
            } else if (isRushed) {
              tokenClass =
                'rounded px-1 py-0.5 bg-[#F5A623]/14 text-[#F8C268] border-b border-[#F5A623]/70 hover:bg-[#F5A623]/25';
            } else if (isFast) {
              tokenClass =
                'rounded px-1 py-0.5 border-b border-[#F5A623]/35 text-[#E2E8F0] hover:bg-[#232A34]';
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

        <div className="mt-auto pt-2 border-t border-[#232A34] flex flex-wrap items-center gap-4 text-[11px] font-mono-tabular text-[#94A3B8]">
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
      </div>

      {/* Right column: Deterministic Tightened Delivery Script + Export */}
      <div className="panel-elevated rounded-lg p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232A34] pb-2.5">
          <div>
            <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
              Tightened Delivery Script
            </h3>
            <p className="font-mono-tabular text-[11px] text-[#94A3B8]">
              Deterministic cleanup · {cadence.tightened.removedFillers} fillers stripped ·{' '}
              {cadence.tightened.insertedPauseCues} breath cues
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyScript}
              className="inline-flex items-center gap-1 rounded border border-[#323C4A] bg-[#13171D] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E2E8F0] hover:border-[#2EE6A6] transition-colors"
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
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1 rounded border border-[#323C4A] bg-[#13171D] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E2E8F0] hover:border-[#4CC9F0] transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
              .md
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 rounded border border-[#323C4A] bg-[#13171D] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E2E8F0] hover:border-[#4CC9F0] transition-colors"
            >
              <FileCode2 className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
              .json
            </button>
          </div>
        </div>

        <div className="space-y-2.5 max-h-[360px] overflow-y-auto pr-1">
          {cadence.tightened.beats.map((beat, idx) => (
            <div key={idx} className="space-y-2">
              <p className="rounded-md border border-[#232A34] bg-[#0E1116] px-3 py-2 text-sm leading-relaxed text-[#E2E8F0]">
                {beat}
              </p>
              {idx < cadence.tightened.beats.length - 1 && (
                <div className="flex items-center gap-2 px-1">
                  <span className="h-px flex-1 bg-[#232A34]" />
                  <span className="font-mono-tabular text-[10px] font-semibold tracking-wider text-[#2EE6A6]">
                    [PAUSE 0.8s]
                  </span>
                  <span className="h-px flex-1 bg-[#232A34]" />
                </div>
              )}
            </div>
          ))}
        </div>

        <p className="mt-auto pt-2 border-t border-[#232A34] text-[11px] text-[#64748B]">
          No cloud LLM rewriting. Beats are formatted deterministically from your real transcript so
          your technical wording stays intact.
        </p>
      </div>
    </div>
  );
}
