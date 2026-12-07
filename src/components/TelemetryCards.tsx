import { useState } from 'react';
import { Info, Gauge, MessageSquareWarning, AudioLines, Award, X } from 'lucide-react';
import type { CadenceAnalysis, DspAnalysis, WhisperJobState } from '../types';

interface TelemetryCardsProps {
  readonly dsp: DspAnalysis | null;
  readonly cadence: CadenceAnalysis | null;
  readonly jobState: WhisperJobState;
}

export function TelemetryCards({ dsp, cadence, jobState }: TelemetryCardsProps) {
  const [showFormula, setShowFormula] = useState(false);

  const isWaitingAi =
    !cadence && (jobState.status === 'loading-model' || jobState.status === 'transcribing');
  const lowAcousticConfidence = Boolean(dsp && (dsp.snrDb < 14 || dsp.clippingRatio > 0.02));

  const scoreTone =
    !cadence
      ? 'text-[#64748B]'
      : cadence.score.total >= 85
        ? 'text-[#2EE6A6]'
        : cadence.score.total >= 70
          ? 'text-[#4CC9F0]'
          : cadence.score.total >= 55
            ? 'text-[#F5A623]'
            : 'text-[#FF5A67]';

  // Map WPM to 0-100% gauge range (80..250 WPM)
  const wpmPct = cadence
    ? Math.max(0, Math.min(100, ((cadence.avgWpm - 80) / (250 - 80)) * 100))
    : 0;
  const idealLeftPct = ((130 - 80) / (250 - 80)) * 100;
  const idealWidthPct = ((160 - 130) / (250 - 80)) * 100;

  return (
    <section aria-label="Telemetry metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
      {/* 1. Overall Cadence Score */}
      <div className="panel-surface rounded-lg p-4 relative flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8]">
              <Award className="h-3.5 w-3.5 text-[#2EE6A6]" aria-hidden="true" />
              Cadence Score
            </span>
            <button
              type="button"
              onClick={() => setShowFormula((v) => !v)}
              aria-expanded={showFormula}
              className="inline-flex items-center gap-1 rounded border border-[#232A34] bg-[#181E26] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#94A3B8] hover:text-[#F1F5F9] transition-colors"
            >
              <Info className="h-3 w-3" aria-hidden="true" />
              Formula
            </button>
          </div>

          <div className="flex items-baseline gap-2">
            <span className={`font-mono-tabular text-3xl font-bold ${scoreTone}`}>
              {cadence ? cadence.score.total : isWaitingAi ? '…' : '--'}
            </span>
            <span className="font-mono-tabular text-xs text-[#64748B]">/ 100</span>
            {cadence && (
              <span
                className={`ml-auto rounded border px-2 py-0.5 font-mono-tabular text-[11px] ${
                  lowAcousticConfidence
                    ? 'border-[#F5A623]/50 bg-[#F5A623]/12 text-[#F5A623]'
                    : 'border-[#232A34] bg-[#181E26] text-[#E2E8F0]'
                }`}
              >
                {lowAcousticConfidence ? 'LOW SNR CAUTION' : cadence.score.grade}
              </span>
            )}
          </div>
        </div>

        <p className="mt-3 text-xs text-[#94A3B8] leading-relaxed">
          {cadence
            ? lowAcousticConfidence && dsp
              ? `Low acoustic SNR (${dsp.snrDb.toFixed(1)} dB) degrades Whisper accuracy and masks soft fillers; inspect Failure Lab before trusting score.`
              : (cadence.score.notes[0] ?? 'Balanced delivery across pace, pauses, and pitch.')
            : isWaitingAi
              ? 'Awaiting local Whisper alignment for composite score...'
              : 'Load or record speech to compute cadence telemetry.'}
        </p>

        {/* Transparent score formula popover */}
        {showFormula && (
          <div className="absolute left-0 right-0 top-full mt-2 z-30 rounded-lg border border-[#323C4A] bg-[#13171D] p-3.5 shadow-2xl space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#F1F5F9]">
                Transparent Score Weights
              </span>
              <button
                type="button"
                onClick={() => setShowFormula(false)}
                aria-label="Close formula breakdown"
                className="text-[#94A3B8] hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-1.5 font-mono-tabular text-xs">
              {[
                { label: 'Speaking Pace (35%)', val: cadence?.score.paceScore },
                { label: 'Filler Cleanliness (30%)', val: cadence?.score.fillerScore },
                { label: 'Pause & Stall Control (20%)', val: cadence?.score.pauseScore },
                { label: 'Pitch Expressiveness (15%)', val: cadence?.score.expressivenessScore },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between text-[#CBD5E1]">
                  <span className="text-[#94A3B8]">{row.label}</span>
                  <span>{row.val !== undefined ? `${row.val}/100` : '--'}</span>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#64748B] leading-snug pt-1 border-t border-[#232A34]">
              Pure deterministic weights over local DSP and Whisper timestamps. No hidden black-box
              LLM grading.
            </p>
          </div>
        )}
      </div>

      {/* 2. Speaking Pace */}
      <div className="panel-surface rounded-lg p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8]">
              <Gauge className="h-3.5 w-3.5 text-[#F5A623]" aria-hidden="true" />
              Speaking Pace
            </span>
            <span className="font-mono-tabular text-[10px] text-[#64748B]">IDEAL 130-160</span>
          </div>

          <div className="flex items-baseline gap-2">
            <span
              className={`font-mono-tabular text-3xl font-bold ${
                !cadence
                  ? 'text-[#64748B]'
                  : cadence.avgWpm > 190
                    ? 'text-[#FF5A67]'
                    : cadence.avgWpm > 165
                      ? 'text-[#F5A623]'
                      : 'text-[#2EE6A6]'
              }`}
            >
              {cadence ? cadence.avgWpm : isWaitingAi ? '…' : '--'}
            </span>
            <span className="font-mono-tabular text-xs text-[#94A3B8]">WPM avg</span>
            {cadence && (
              <span className="ml-auto font-mono-tabular text-xs text-[#94A3B8]">
                Peak <strong className="text-[#F1F5F9]">{cadence.peakWpm}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Pace ideal band gauge */}
        <div className="mt-3 space-y-1.5">
          <div className="relative h-2 rounded-full bg-[#1C232E] overflow-hidden">
            <div
              className="absolute top-0 bottom-0 bg-[#2EE6A6]/35 border-x border-[#2EE6A6]/70"
              style={{ left: `${idealLeftPct}%`, width: `${idealWidthPct}%` }}
            />
            {cadence && (
              <div
                className="absolute top-0 bottom-0 w-1.5 -ml-0.5 rounded-full bg-[#F8FAFC]"
                style={{ left: `${wpmPct}%` }}
              />
            )}
          </div>
          <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#64748B]">
            <span>80</span>
            <span>130–160 ideal</span>
            <span>250 WPM</span>
          </div>
        </div>
      </div>

      {/* 3. Filler Density */}
      <div className="panel-surface rounded-lg p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8]">
              <MessageSquareWarning className="h-3.5 w-3.5 text-[#FF5A67]" aria-hidden="true" />
              Filler Density
            </span>
            {cadence && (
              <span className="font-mono-tabular text-[10px] text-[#94A3B8]">
                {cadence.fillers.length} TOTAL
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2">
            <span
              className={`font-mono-tabular text-3xl font-bold ${
                !cadence
                  ? 'text-[#64748B]'
                  : cadence.fillersPerMin === 0
                    ? 'text-[#2EE6A6]'
                    : cadence.fillersPerMin <= 3
                      ? 'text-[#F5A623]'
                      : 'text-[#FF5A67]'
              }`}
            >
              {cadence ? cadence.fillersPerMin.toFixed(1) : isWaitingAi ? '…' : '--'}
            </span>
            <span className="font-mono-tabular text-xs text-[#94A3B8]">/ min</span>
          </div>

          {cadence && cadence.topFillerCounts.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1">
              {cadence.topFillerCounts.slice(0, 4).map((item) => (
                <span
                  key={item.phrase}
                  className="rounded border border-[#FF5A67]/35 bg-[#FF5A67]/10 px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#FF5A67]"
                >
                  {item.phrase} ×{item.count}
                </span>
              ))}
            </div>
          ) : (
            <p className="mt-2.5 text-xs text-[#94A3B8]">
              {cadence ? 'No lexical fillers detected in transcript.' : 'Pending transcript scan.'}
            </p>
          )}
        </div>

        <p className="mt-2 text-[10px] text-[#64748B] leading-snug">
          Note: Whisper can smooth soft &ldquo;um/uh&rdquo; disfluencies; inspect pauses alongside
          filler pins.
        </p>
      </div>

      {/* 4. Pause & Pitch Expressiveness */}
      <div className="panel-surface rounded-lg p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8]">
              <AudioLines className="h-3.5 w-3.5 text-[#4CC9F0]" aria-hidden="true" />
              Pause &amp; Pitch Range
            </span>
            {dsp?.pitchStats.monotoneWarning && (
              <span className="rounded border border-[#F5A623]/40 bg-[#F5A623]/12 px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#F5A623]">
                MONOTONE
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2">
            <span className="font-mono-tabular text-3xl font-bold text-[#4CC9F0]">
              {dsp ? dsp.pitchStats.rangeSemitones.toFixed(1) : '--'}
            </span>
            <span className="font-mono-tabular text-xs text-[#94A3B8]">semitones</span>
            {dsp?.pitchStats.medianHz && (
              <span className="ml-auto font-mono-tabular text-xs text-[#94A3B8]">
                {Math.round(dsp.pitchStats.medianHz)} Hz
              </span>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5 pt-2.5 border-t border-[#232A34] font-mono-tabular text-[11px]">
          <div>
            <div className="text-[#64748B] text-[10px]">PAUSE %</div>
            <div className="text-[#E2E8F0] font-semibold">
              {dsp ? `${(dsp.pauseRatio * 100).toFixed(0)}%` : '--'}
            </div>
          </div>
          <div>
            <div className="text-[#64748B] text-[10px]">DELIB</div>
            <div className="text-[#2EE6A6] font-semibold">
              {dsp ? dsp.deliberatePauseCount : '--'}
            </div>
          </div>
          <div>
            <div className="text-[#64748B] text-[10px]">STALLS</div>
            <div
              className={`font-semibold ${
                dsp && dsp.stallCount > 0 ? 'text-[#FF5A67]' : 'text-[#E2E8F0]'
              }`}
            >
              {dsp ? dsp.stallCount : '--'}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
