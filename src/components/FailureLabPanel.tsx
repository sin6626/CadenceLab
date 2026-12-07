import { AlertOctagon, FlaskConical, PlayCircle, Cpu, ShieldCheck } from 'lucide-react';
import type { AudioSource, CadenceAnalysis, DspAnalysis, WhisperBackend } from '../types';
import { Badge, Button, Card, Tooltip } from './ui';

interface FailureLabPanelProps {
  readonly source: AudioSource | null;
  readonly dsp: DspAnalysis | null;
  readonly cadence: CadenceAnalysis | null;
  readonly activeBackend: WhisperBackend | null;
  readonly fallbackReason?: string;
  readonly isStressSampleActive: boolean;
  readonly onRunStressSample: () => void;
}

export function FailureLabPanel({
  source,
  dsp,
  cadence,
  activeBackend,
  fallbackReason,
  isStressSampleActive,
  onRunStressSample,
}: FailureLabPanelProps) {
  const wer = cadence?.wer ?? null;

  return (
    <div className="space-y-4">
      {/* Interactive Stress Test & Live WER Harness */}
      <Card variant="elevated" className="p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#232B36] pb-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#4CC9F0]" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                Live Ground-Truth WER &amp; Acoustic Stress Harness
              </h3>
            </div>
            <p className="text-xs text-[#94A3B8] max-w-2xl">
              Every built-in sample includes its known reference script. Run the intentionally
              degraded cafe-noise stress clip right inside this browser to inspect real{' '}
              <code className="font-mono-tabular text-[#E2E8F0]">Xenova/whisper-tiny.en</code>{' '}
              substitutions, dropped fillers, and low-SNR drift.
            </p>
          </div>

          <Button
            variant="accent"
            size="sm"
            onClick={onRunStressSample}
            className="font-mono-tabular shrink-0"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            {isStressSampleActive ? 'Re-run Noisy Stress Sample' : 'Load & Run Noisy Stress Sample'}
          </Button>
        </div>

        {/* Real measured WER readout */}
        {wer && source?.kind === 'sample' ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <Tooltip content="Word Error Rate = (Substitutions + Deletions + Insertions) / Reference Words.">
                <Card variant="inset" className="p-2.5 cursor-help">
                  <div className="font-mono-tabular text-[10px] text-[#64748B] uppercase">
                    Measured WER
                  </div>
                  <div
                    className={`font-mono-tabular text-xl font-bold mt-0.5 ${
                      wer.wer > 0.2
                        ? 'text-[#FF5A67]'
                        : wer.wer > 0.08
                          ? 'text-[#F5A623]'
                          : 'text-[#2EE6A6]'
                    }`}
                  >
                    {(wer.wer * 100).toFixed(1)}%
                  </div>
                </Card>
              </Tooltip>

              <Card variant="inset" className="p-2.5">
                <div className="font-mono-tabular text-[10px] text-[#64748B] uppercase">
                  Word Accuracy
                </div>
                <div className="font-mono-tabular text-xl font-bold text-[#F8FAFC] mt-0.5">
                  {wer.accuracyPct.toFixed(1)}%
                </div>
              </Card>

              <Card variant="inset" className="p-2.5">
                <div className="font-mono-tabular text-[10px] text-[#64748B] uppercase">
                  Sub / Del / Ins
                </div>
                <div className="font-mono-tabular text-sm font-semibold text-[#E2E8F0] mt-1.5">
                  <span className="text-[#FF5A67]">{wer.substitutions}S</span> ·{' '}
                  <span className="text-[#94A3B8]">{wer.deletions}D</span> ·{' '}
                  <span className="text-[#F5A623]">{wer.insertions}I</span>
                </div>
              </Card>

              <Card variant="inset" className="p-2.5">
                <div className="font-mono-tabular text-[10px] text-[#64748B] uppercase">
                  Measured SNR
                </div>
                <div
                  className={`font-mono-tabular text-xl font-bold mt-0.5 ${
                    dsp && dsp.snrDb < 14 ? 'text-[#F5A623]' : 'text-[#2EE6A6]'
                  }`}
                >
                  {dsp ? `${dsp.snrDb.toFixed(1)} dB` : '--'}
                </div>
              </Card>

              <Tooltip content="Raw adjacent-frame octave halving/doubling jumps caught before 5-frame median smoothing.">
                <Card variant="inset" className="p-2.5 cursor-help">
                  <div className="font-mono-tabular text-[10px] text-[#64748B] uppercase">
                    F0 Octave Jumps
                  </div>
                  <div className="font-mono-tabular text-xl font-bold text-[#4CC9F0] mt-0.5">
                    {dsp ? dsp.pitchStats.octaveJumpCount : '--'}
                  </div>
                </Card>
              </Tooltip>
            </div>

            {/* Word-by-word alignment diff */}
            <Card variant="inset" className="p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tabular text-[11px]">
                <span className="text-[#94A3B8]">
                  ALIGNMENT DIFF · <strong className="text-[#F8FAFC]">{source.title}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-3 text-[10px]">
                  <span className="text-[#2EE6A6]">Match</span>
                  <span className="text-[#FF6B77]">Substitution (ref→hyp)</span>
                  <span className="text-[#94A3B8] line-through">Deletion</span>
                  <span className="text-[#F5A623]">+Insertion</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 font-mono-tabular text-xs leading-relaxed">
                {wer.diffTokens.map((tok, idx) => {
                  if (tok.op === 'match') {
                    return (
                      <span
                        key={idx}
                        className="rounded bg-[#2EE6A6]/10 px-1.5 py-0.5 text-[#A7F3D0]"
                      >
                        {tok.hypothesis}
                      </span>
                    );
                  }
                  if (tok.op === 'sub') {
                    return (
                      <span
                        key={idx}
                        className="rounded border border-[#FF5A67]/40 bg-[#FF5A67]/15 px-1.5 py-0.5 text-[#FF808A]"
                      >
                        {tok.reference}→{tok.hypothesis}
                      </span>
                    );
                  }
                  if (tok.op === 'del') {
                    return (
                      <span
                        key={idx}
                        className="rounded bg-[#1E2530] px-1.5 py-0.5 text-[#94A3B8] line-through"
                        title="Dropped by Whisper"
                      >
                        {tok.reference}
                      </span>
                    );
                  }
                  return (
                    <span
                      key={idx}
                      className="rounded border border-[#F5A623]/40 bg-[#F5A623]/15 px-1.5 py-0.5 text-[#F5A623]"
                      title="Inserted by Whisper"
                    >
                      +{tok.hypothesis}
                    </span>
                  );
                })}
              </div>
            </Card>
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-[#2A3340] bg-[#0D1016] p-4 text-xs text-[#94A3B8]">
            Select any built-in sample (or click &ldquo;Load &amp; Run Noisy Stress Sample&rdquo;)
            to run a live Word Error Rate alignment against its reference script. Custom recordings
            and uploaded files do not have a reference ground truth.
          </div>
        )}
      </Card>

      {/* 3 Verified AI & DSP Failure Modes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Card variant="elevated" className="p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <Badge tone="coral">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              01 · Disfluency Smoothing
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#F8FAFC]">
              Whisper drops quiet &ldquo;um&rdquo; and &ldquo;uh&rdquo; tokens
            </h4>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Whisper is trained on cleaned captions, so soft hesitations frequently vanish or drift
              under noise while explicit lexical crutches (&ldquo;basically&rdquo;, &ldquo;like&rdquo;,
              &ldquo;you know&rdquo;) remain visible.
            </p>
          </div>
          <p className="text-[11px] text-[#CBD5E1] pt-2 border-t border-[#232B36]">
            <strong>Mitigation:</strong> CadenceLab pairs lexical filler tagging with raw Web Audio
            pause/stall segmentation so hesitation gaps stay visible even when Whisper cleans text.
          </p>
        </Card>

        <Card variant="elevated" className="p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <Badge tone="amber">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              02 · Low-SNR &amp; Clipping Drift
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#F8FAFC]">
              Rapid domain jargon degrades under noise
            </h4>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              On <code className="font-mono-tabular text-[#E2E8F0]">whisper-tiny.en</code> (~39M
              params), low-SNR background chatter and clipped mics distort technical terms (such as
              &ldquo;WebGPU&rdquo; or &ldquo;autocorrelation&rdquo;) and skew WPM counts.
            </p>
          </div>
          <p className="text-[11px] text-[#CBD5E1] pt-2 border-t border-[#232B36]">
            <strong>Mitigation:</strong> Live SNR (dB) and clipping (%) meters flag degraded clips
            with a <code className="font-mono-tabular text-[#F5A623]">LOW SNR CAUTION</code> badge
            on the score card before you trust noisy metrics.
          </p>
        </Card>

        <Card variant="elevated" className="p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <Badge tone="cyan">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              03 · Pitch F0 Octave Errors
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#F8FAFC]">
              YIN can halve or double creaky voice F0
            </h4>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Time-domain autocorrelation (YIN) occasionally locks onto a subharmonic or second
              harmonic during vocal fry, whispered endings, or broadband cafe noise, inflating raw
              min/max pitch span.
            </p>
          </div>
          <p className="text-[11px] text-[#CBD5E1] pt-2 border-t border-[#232B36]">
            <strong>Mitigation:</strong> CadenceLab applies a 5-frame median smoother, measures
            robust 10th-to-90th percentile semitone spread, and reports raw octave jump counts.
          </p>
        </Card>
      </div>

      {/* Transparent Architecture & Open-Source Disclosure */}
      <Card className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#2EE6A6]">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            Local Inference Architecture
          </div>
          <p className="text-[#94A3B8] leading-relaxed">
            Audio decoding, RMS envelopes, VAD pause segmentation, and YIN F0 pitch tracking run
            synchronously via Web Audio API and pure TypeScript DSP. Speech recognition runs{' '}
            <code className="font-mono-tabular text-[#E2E8F0]">Xenova/whisper-tiny.en</code> via{' '}
            <code className="font-mono-tabular text-[#E2E8F0]">@huggingface/transformers</code>{' '}
            inside a dedicated Web Worker with WebGPU acceleration and automatic WASM q8 fallback.
          </p>
          {activeBackend && (
            <p className="font-mono-tabular text-[11px] text-[#CBD5E1]">
              Active runtime backend:{' '}
              <strong className="text-[#2EE6A6]">{activeBackend.toUpperCase()}</strong>
              {fallbackReason ? ` (${fallbackReason})` : ''}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#4CC9F0]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Credits &amp; Hackathon Disclosure
          </div>
          <p className="text-[#94A3B8] leading-relaxed">
            Built with React 19, TypeScript, Tailwind CSS v4, Radix UI Primitives, Motion physics
            springs, Lucide icons, Web Audio API, and Hugging Face Transformers.js (ONNX Runtime
            Web). Zero backend servers, zero telemetry trackers, and zero third-party speech API
            keys. AI coding assistants were used to accelerate scaffolding, DSP tests, and UI
            iteration; all audio inference metrics and failure modes were verified end-to-end in a
            real browser.
          </p>
        </div>
      </Card>
    </div>
  );
}
