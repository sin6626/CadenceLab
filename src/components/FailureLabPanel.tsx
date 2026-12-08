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
      <Card variant="elevated" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEEBE3] pb-3.5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              <h3 className="font-display text-sm font-semibold text-[#141518]">
                Live Ground-Truth WER &amp; Acoustic Stress Harness
              </h3>
            </div>
            <p className="text-xs text-[#4B505B] max-w-2xl leading-relaxed">
              Every built-in sample includes its known reference script. Run the intentionally
              degraded cafe-noise stress clip right inside this browser to inspect real{' '}
              <code className="font-mono-tabular font-medium text-[#141518] bg-[#F2F0EA] px-1.5 py-0.5 rounded">
                Xenova/whisper-tiny.en
              </code>{' '}
              substitutions, dropped fillers, and low-SNR drift.
            </p>
          </div>

          <Button
            variant="accent"
            size="sm"
            onClick={onRunStressSample}
            className="shrink-0 rounded-full px-3.5"
          >
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            {isStressSampleActive ? 'Re-run Noisy Stress Sample' : 'Load & Run Noisy Stress Sample'}
          </Button>
        </div>

        {/* Real measured WER readout */}
        {wer && source?.kind === 'sample' ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <Card variant="inset" className="p-3.5">
                <Tooltip content="Word Error Rate = (Substitutions + Deletions + Insertions) / Reference Words.">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B505B] hover:text-[#141518] transition-colors rounded"
                  >
                    <span>Measured WER</span>
                    <HelpCircle className="h-3 w-3 text-[#7C828F]" aria-hidden="true" />
                  </button>
                </Tooltip>
                <div
                  className={`font-mono-tabular text-xl font-bold mt-1 ${
                    wer.wer > 0.2
                      ? 'text-[#C73814]'
                      : wer.wer > 0.08
                        ? 'text-[#B45309]'
                        : 'text-[#06694E]'
                  }`}
                >
                  {(wer.wer * 100).toFixed(1)}%
                </div>
              </Card>

              <Card variant="inset" className="p-3.5">
                <div className="text-[11px] font-medium text-[#4B505B]">Word accuracy</div>
                <div className="font-mono-tabular text-xl font-bold text-[#141518] mt-1">
                  {wer.accuracyPct.toFixed(1)}%
                </div>
              </Card>

              <Card variant="inset" className="p-3.5">
                <div className="text-[11px] font-medium text-[#4B505B]">Sub / Del / Ins</div>
                <div className="font-mono-tabular text-sm font-semibold text-[#141518] mt-2">
                  <span className="text-[#C73814]">{wer.substitutions}S</span> ·{' '}
                  <span className="text-[#636976]">{wer.deletions}D</span> ·{' '}
                  <span className="text-[#B45309]">{wer.insertions}I</span>
                </div>
              </Card>

              <Card variant="inset" className="p-3.5">
                <div className="text-[11px] font-medium text-[#4B505B]">Measured SNR</div>
                <div
                  className={`font-mono-tabular text-xl font-bold mt-1 ${
                    dsp && dsp.snrDb < 14 ? 'text-[#B45309]' : 'text-[#06694E]'
                  }`}
                >
                  {dsp ? `${dsp.snrDb.toFixed(1)} dB` : '--'}
                </div>
              </Card>

              <Card variant="inset" className="p-3.5">
                <Tooltip content="Raw adjacent-frame octave halving/doubling jumps caught before 5-frame median smoothing.">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#4B505B] hover:text-[#141518] transition-colors rounded"
                  >
                    <span>F0 octave jumps</span>
                    <HelpCircle className="h-3 w-3 text-[#7C828F]" aria-hidden="true" />
                  </button>
                </Tooltip>
                <div className="font-mono-tabular text-xl font-bold text-[#1D4ED8] mt-1">
                  {dsp ? dsp.pitchStats.octaveJumpCount : '--'}
                </div>
              </Card>
            </div>

            {/* Word-by-word light-paper alignment diff */}
            <Card variant="inset" className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#4B505B]">
                  Alignment diff · <strong className="text-[#141518]">{source.title}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
                  <span className="text-[#06694E]">Match</span>
                  <span className="text-[#B92B0C]">Substitution (ref→hyp)</span>
                  <span className="text-[#636976] line-through">Deletion</span>
                  <span className="text-[#A14B08]">+Insertion</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 font-mono-tabular text-xs leading-relaxed">
                {wer.diffTokens.map((tok, idx) => {
                  if (tok.op === 'match') {
                    return (
                      <span
                        key={idx}
                        className="rounded-md border border-[#A7F3D0]/80 bg-[#ECFDF5] px-2 py-0.5 text-[#06694E]"
                      >
                        {tok.hypothesis}
                      </span>
                    );
                  }
                  if (tok.op === 'sub') {
                    return (
                      <span
                        key={idx}
                        className="rounded-md border border-[#F5C2B2] bg-[#FFF1EC] px-2 py-0.5 text-[#B92B0C]"
                      >
                        {tok.reference}→{tok.hypothesis}
                      </span>
                    );
                  }
                  if (tok.op === 'del') {
                    return (
                      <span
                        key={idx}
                        className="rounded-md bg-[#ECEAE3] px-2 py-0.5 text-[#5F6572] line-through"
                        title="Dropped by Whisper"
                      >
                        {tok.reference}
                      </span>
                    );
                  }
                  return (
                    <span
                      key={idx}
                      className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-2 py-0.5 text-[#A14B08]"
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
          <div className="rounded-xl border border-dashed border-[#D8D4C9] bg-[#FAF9F5] p-5 text-xs text-[#4B505B]">
            Select any built-in sample (or click &ldquo;Load &amp; Run Noisy Stress Sample&rdquo;)
            to run a live Word Error Rate alignment against its reference script. Custom recordings
            and uploaded files do not have a reference ground truth.
          </div>
        )}
      </Card>

      {/* 3 Verified AI & DSP Failure Modes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card variant="elevated" className="p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-2.5">
            <Badge tone="coral">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              01 · Disfluency smoothing
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#141518]">
              Whisper drops quiet &ldquo;um&rdquo; and &ldquo;uh&rdquo; tokens
            </h4>
            <p className="text-xs text-[#4B505B] leading-relaxed">
              Whisper is trained on cleaned captions, so soft hesitations frequently vanish or drift
              under noise while explicit lexical crutches (&ldquo;basically&rdquo;, &ldquo;like&rdquo;,
              &ldquo;you know&rdquo;) remain visible.
            </p>
          </div>
          <p className="text-[11px] text-[#3E434D] pt-3 border-t border-[#EEEBE3] leading-relaxed">
            <strong className="text-[#141518]">Mitigation:</strong> CadenceLab runs cross-modal
            acoustic-lexical fusion over un-transcribed gaps (YIN voicing clarity + flat F0
            stability) to flag hidden vocal hesitations as amber diamonds alongside pause bands
            {cadence ? (
              <>
                {' '}
                —{' '}
                <span className="font-mono-tabular font-semibold text-[#A14B08]">
                  {cadence.fusion.acousticHesitations.length} acoustic hesitation
                  {cadence.fusion.acousticHesitations.length === 1 ? '' : 's'}
                </span>{' '}
                caught on this clip.
              </>
            ) : (
              '.'
            )}
          </p>
        </Card>

        <Card variant="elevated" className="p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-2.5">
            <Badge tone="amber">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              02 · Low-SNR &amp; muffled jargon drift
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#141518]">
              Rapid domain jargon degrades under noise
            </h4>
            <p className="text-xs text-[#4B505B] leading-relaxed">
              On{' '}
              <code className="font-mono-tabular text-[#141518] bg-[#F2F0EA] px-1 py-0.5 rounded">
                whisper-tiny.en
              </code>{' '}
              (~39M params), low-SNR background chatter, muffled vocals, or clipped mics distort
              technical terms (such as &ldquo;WebGPU&rdquo; or &ldquo;autocorrelation&rdquo;) and
              skew WPM counts.
            </p>
          </div>
          <p className="text-[11px] text-[#3E434D] pt-3 border-t border-[#EEEBE3] leading-relaxed">
            <strong className="text-[#141518]">Mitigation:</strong> Live SNR (dB) and clipping (%)
            meters monitor distortion and flag degraded clips with a{' '}
            <code className="font-mono-tabular font-semibold text-[#A14B08] bg-[#FFFBEB] px-1 py-0.5 rounded">
              LOW SNR CAUTION
            </code>{' '}
            badge on the score card before you trust noisy metrics.
          </p>
        </Card>

        <Card variant="elevated" className="p-5 space-y-3 flex flex-col justify-between">
          <div className="space-y-2.5">
            <Badge tone="cyan">
              <AlertOctagon className="h-3 w-3" aria-hidden="true" />
              03 · Pitch F0 octave errors
            </Badge>
            <h4 className="font-display text-sm font-semibold text-[#141518]">
              YIN can halve or double creaky voice F0
            </h4>
            <p className="text-xs text-[#4B505B] leading-relaxed">
              Time-domain autocorrelation (YIN) occasionally locks onto a subharmonic or second
              harmonic during vocal fry, whispered endings, or broadband cafe noise, inflating raw
              min/max pitch span.
            </p>
          </div>
          <p className="text-[11px] text-[#3E434D] pt-3 border-t border-[#EEEBE3] leading-relaxed">
            <strong className="text-[#141518]">Mitigation:</strong> CadenceLab applies a 5-frame
            median smoother, measures robust 10th-to-90th percentile semitone spread, and reports
            raw octave jump counts.
          </p>
        </Card>
      </div>

      {/* Transparent Architecture & Open-Source Disclosure */}
      <Card className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#06694E]">
            <Cpu className="h-3.5 w-3.5 text-[#0F9D78]" aria-hidden="true" />
            Local inference architecture
          </div>
          <p className="text-[#4B505B] leading-relaxed">
            Audio decoding, RMS envelopes, VAD pause segmentation, and YIN F0 pitch tracking run
            synchronously via Web Audio API and pure TypeScript DSP. Speech recognition runs{' '}
            <code className="font-mono-tabular text-[#141518] bg-[#F2F0EA] px-1 py-0.5 rounded">
              Xenova/whisper-tiny.en
            </code>{' '}
            via{' '}
            <code className="font-mono-tabular text-[#141518] bg-[#F2F0EA] px-1 py-0.5 rounded">
              @huggingface/transformers
            </code>{' '}
            inside a dedicated Web Worker with WebGPU acceleration and automatic WASM q8 fallback,
            then fuses word timestamps with 50 ms YIN F0 and 25 ms RMS frames in under 3 ms to
            catch un-transcribed vocal hesitations, rushed monotone bursts, and statement uptalk.
          </p>
          {activeBackend && (
            <p className="font-mono-tabular text-[11px] text-[#4B505B] pt-1">
              Active runtime backend:{' '}
              <strong className="text-[#06694E]">{activeBackend.toUpperCase()}</strong>
              {fallbackReason ? ` (${fallbackReason})` : ''}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1D4ED8]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
            Credits &amp; hackathon disclosure
          </div>
          <p className="text-[#4B505B] leading-relaxed">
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
