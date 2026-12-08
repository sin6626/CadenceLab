import { AlertOctagon, FlaskConical, PlayCircle, Cpu, ShieldCheck, HelpCircle } from 'lucide-react';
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
      <Card variant="elevated" className="p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/[0.07] pb-3.5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-[#F4F7FB]">
                Live Ground-Truth WER &amp; Acoustic Stress Harness
              </h3>
            </div>
            <p className="text-xs text-[#94A3B8] max-w-2xl leading-relaxed">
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
            className="shrink-0"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            {isStressSampleActive ? 'Re-run Noisy Stress Sample' : 'Load & Run Noisy Stress Sample'}
          </Button>
        </div>

        {/* Real measured WER readout */}
        {wer && source?.kind === 'sample' ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <Card variant="inset" className="p-3">
                <Tooltip content="Word Error Rate = (Substitutions + Deletions + Insertions) / Reference Words.">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#94A3B8] hover:text-[#E2E8F0] transition-colors rounded"
                  >
                    <span>Measured WER</span>
                    <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
                  </button>
                </Tooltip>
                <div
                  className={`font-mono-tabular text-xl font-bold mt-1 ${
                    wer.wer > 0.2
                      ? 'text-[#FB7185]'
                      : wer.wer > 0.08
                        ? 'text-[#F59E0B]'
                        : 'text-[#34D399]'
                  }`}
                >
                  {(wer.wer * 100).toFixed(1)}%
                </div>
              </Card>

              <Card variant="inset" className="p-3">
                <div className="text-[11px] font-medium text-[#94A3B8]">Word accuracy</div>
                <div className="font-mono-tabular text-xl font-bold text-[#F4F7FB] mt-1">
                  {wer.accuracyPct.toFixed(1)}%
                </div>
              </Card>

              <Card variant="inset" className="p-3">
                <div className="text-[11px] font-medium text-[#94A3B8]">Sub / Del / Ins</div>
                <div className="font-mono-tabular text-sm font-semibold text-[#E2E8F0] mt-2">
                  <span className="text-[#FB7185]">{wer.substitutions}S</span> ·{' '}
                  <span className="text-[#94A3B8]">{wer.deletions}D</span> ·{' '}
                  <span className="text-[#F59E0B]">{wer.insertions}I</span>
                </div>
              </Card>

              <Card variant="inset" className="p-3">
                <div className="text-[11px] font-medium text-[#94A3B8]">Measured SNR</div>
                <div
                  className={`font-mono-tabular text-xl font-bold mt-1 ${
                    dsp && dsp.snrDb < 14 ? 'text-[#F59E0B]' : 'text-[#34D399]'
                  }`}
                >
                  {dsp ? `${dsp.snrDb.toFixed(1)} dB` : '--'}
                </div>
              </Card>

              <Card variant="inset" className="p-3">
                <Tooltip content="Raw adjacent-frame octave halving/doubling jumps caught before 5-frame median smoothing.">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#94A3B8] hover:text-[#E2E8F0] transition-colors rounded"
                  >
                    <span>F0 octave jumps</span>
                    <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
                  </button>
                </Tooltip>
                <div className="font-mono-tabular text-xl font-bold text-[#38BDF8] mt-1">
                  {dsp ? dsp.pitchStats.octaveJumpCount : '--'}
                </div>
              </Card>
            </div>

            {/* Word-by-word alignment diff */}
            <Card variant="inset" className="p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#94A3B8]">
                  Alignment diff · <strong className="text-[#F4F7FB]">{source.title}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="text-[#34D399]">Match</span>
                  <span className="text-[#FDA4AF]">Substitution (ref→hyp)</span>
                  <span className="text-[#94A3B8] line-through">Deletion</span>
                  <span className="text-[#FCD34D]">+Insertion</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 font-mono-tabular text-xs leading-relaxed">
                {wer.diffTokens.map((tok, idx) => {
                  if (tok.op === 'match') {
                    return (
                      <span
                        key={idx}
                        className="rounded-md bg-[#34D399]/10 px-2 py-0.5 text-[#A7F3D0]"
                      >
                        {tok.hypothesis}
                      </span>
                    );
                  }
                  if (tok.op === 'sub') {
                    return (
                      <span
                        key={idx}
                        className="rounded-md border border-[#FB7185]/35 bg-[#FB7185]/14 px-2 py-0.5 text-[#FDA4AF]"
                      >
                        {tok.reference}→{tok.hypothesis}
                      </span>
                    );
                  }
                  if (tok.op === 'del') {
                    return (
                      <span
                        key={idx}
                        className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[#94A3B8] line-through"
                        title="Dropped by Whisper"
                      >
                        {tok.reference}
                      </span>
                    );
                  }
                  return (
                    <span
                      key={idx}
                      className="rounded-md border border-[#F59E0B]/35 bg-[#F59E0B]/14 px-2 py-0.5 text-[#FCD34D]"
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
          <div className="rounded-xl border border-dashed border-white/[0.10] bg-[#0B0E15] p-5 text-xs text-[#94A3B8]">
            Select any built-in sample (or click &ldquo;Load &amp; Run Noisy Stress Sample&rdquo;)
            to run a live Word Error Rate alignment against its reference script. Custom recordings
            and uploaded files do not have a reference ground truth.
          </div>
        )}
      </Card>

      {/* 3 Verified AI & DSP Failure Modes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <Card variant="elevated" className="p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <Badge tone="coral">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              01 · Disfluency smoothing
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#F4F7FB]">
              Whisper drops quiet &ldquo;um&rdquo; and &ldquo;uh&rdquo; tokens
            </h4>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Whisper is trained on cleaned captions, so soft hesitations frequently vanish or drift
              under noise while explicit lexical crutches (&ldquo;basically&rdquo;, &ldquo;like&rdquo;,
              &ldquo;you know&rdquo;) remain visible.
            </p>
          </div>
          <p className="text-[11px] text-[#CBD5E1] pt-2.5 border-t border-white/[0.06] leading-relaxed">
            <strong>Mitigation:</strong> CadenceLab pairs lexical filler tagging with raw Web Audio
            pause/stall segmentation so hesitation gaps stay visible even when Whisper cleans text.
          </p>
        </Card>

        <Card variant="elevated" className="p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <Badge tone="amber">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              02 · Low-SNR &amp; clipping drift
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#F4F7FB]">
              Rapid domain jargon degrades under noise
            </h4>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              On <code className="font-mono-tabular text-[#E2E8F0]">whisper-tiny.en</code> (~39M
              params), low-SNR background chatter and clipped mics distort technical terms (such as
              &ldquo;WebGPU&rdquo; or &ldquo;autocorrelation&rdquo;) and skew WPM counts.
            </p>
          </div>
          <p className="text-[11px] text-[#CBD5E1] pt-2.5 border-t border-white/[0.06] leading-relaxed">
            <strong>Mitigation:</strong> Live SNR (dB) and clipping (%) meters flag degraded clips
            with a <code className="font-mono-tabular text-[#FCD34D]">LOW SNR CAUTION</code> badge
            on the score card before you trust noisy metrics.
          </p>
        </Card>

        <Card variant="elevated" className="p-4 space-y-2.5 flex flex-col justify-between">
          <div className="space-y-2">
            <Badge tone="cyan">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              03 · Pitch F0 octave errors
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#F4F7FB]">
              YIN can halve or double creaky voice F0
            </h4>
            <p className="text-xs text-[#94A3B8] leading-relaxed">
              Time-domain autocorrelation (YIN) occasionally locks onto a subharmonic or second
              harmonic during vocal fry, whispered endings, or broadband cafe noise, inflating raw
              min/max pitch span.
            </p>
          </div>
          <p className="text-[11px] text-[#CBD5E1] pt-2.5 border-t border-white/[0.06] leading-relaxed">
            <strong>Mitigation:</strong> CadenceLab applies a 5-frame median smoother, measures
            robust 10th-to-90th percentile semitone spread, and reports raw octave jump counts.
          </p>
        </Card>
      </div>

      {/* Transparent Architecture & Open-Source Disclosure */}
      <Card className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#6EE7B7]">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            Local inference architecture
          </div>
          <p className="text-[#94A3B8] leading-relaxed">
            Audio decoding, RMS envelopes, VAD pause segmentation, and YIN F0 pitch tracking run
            synchronously via Web Audio API and pure TypeScript DSP. Speech recognition runs{' '}
            <code className="font-mono-tabular text-[#E2E8F0]">Xenova/whisper-tiny.en</code> via{' '}
            <code className="font-mono-tabular text-[#E2E8F0]">@huggingface/transformers</code>{' '}
            inside a dedicated Web Worker with WebGPU acceleration and automatic WASM q8 fallback.
          </p>
          {activeBackend && (
            <p className="font-mono-tabular text-[11px] text-[#CBD5E1] pt-1">
              Active runtime backend:{' '}
              <strong className="text-[#34D399]">{activeBackend.toUpperCase()}</strong>
              {fallbackReason ? ` (${fallbackReason})` : ''}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#7DD3FC]">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Credits &amp; hackathon disclosure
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
