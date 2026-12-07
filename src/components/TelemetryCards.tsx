import { useState } from 'react';
import { motion } from 'motion/react';
import { Info, Gauge, MessageSquareWarning, AudioLines, Award, X, HelpCircle } from 'lucide-react';
import type { CadenceAnalysis, DspAnalysis, WhisperJobState } from '../types';
import {
  Badge,
  Button,
  Card,
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
} from './ui';
import { smoothSpring, snappySpring } from '../lib/motion';

interface TelemetryCardsProps {
  readonly dsp: DspAnalysis | null;
  readonly cadence: CadenceAnalysis | null;
  readonly jobState: WhisperJobState;
}

export function TelemetryCards({ dsp, cadence, jobState }: TelemetryCardsProps) {
  const [formulaOpen, setFormulaOpen] = useState(false);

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
      {/* 1. Overall Cadence Score + Radix Popover Formula Breakdown */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8]">
              <Award className="h-3.5 w-3.5 text-[#2EE6A6]" aria-hidden="true" />
              Cadence Score
            </span>

            <Popover open={formulaOpen} onOpenChange={setFormulaOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="surface"
                  size="xs"
                  className="h-6 px-2 font-mono-tabular text-[10px]"
                  aria-expanded={formulaOpen}
                >
                  <Info className="h-3 w-3 text-[#4CC9F0]" aria-hidden="true" />
                  Formula
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#F8FAFC]">
                    Transparent Score Weights
                  </span>
                  <PopoverClose
                    aria-label="Close formula breakdown"
                    className="rounded p-0.5 text-[#94A3B8] hover:text-white transition-colors"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </PopoverClose>
                </div>

                <div className="space-y-2.5 font-mono-tabular text-xs">
                  {[
                    { label: 'Speaking Pace (35%)', val: cadence?.score.paceScore, color: '#2EE6A6' },
                    { label: 'Filler Cleanliness (30%)', val: cadence?.score.fillerScore, color: '#FF5A67' },
                    { label: 'Pause & Stall Control (20%)', val: cadence?.score.pauseScore, color: '#F5A623' },
                    { label: 'Pitch Expressiveness (15%)', val: cadence?.score.expressivenessScore, color: '#4CC9F0' },
                  ].map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[#CBD5E1]">
                        <span className="text-[#94A3B8]">{row.label}</span>
                        <span className="font-semibold">
                          {row.val !== undefined ? `${row.val}/100` : '--'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#1C232E] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${row.val ?? 0}%` }}
                          transition={smoothSpring}
                          className="h-full rounded-full"
                          style={{ backgroundColor: row.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-[#64748B] leading-snug pt-2 border-t border-[#232B36]">
                  Pure deterministic weights over local DSP and Whisper timestamps. Zero opaque LLM
                  scoring.
                </p>
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex items-baseline gap-2">
            <motion.span
              key={cadence ? `score-${cadence.score.total}` : 'score-idle'}
              initial={{ opacity: 0.4, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={snappySpring}
              className={`font-mono-tabular text-3xl font-bold tracking-tight ${scoreTone}`}
            >
              {cadence ? cadence.score.total : isWaitingAi ? '…' : '--'}
            </motion.span>
            <span className="font-mono-tabular text-xs text-[#64748B]">/ 100</span>
            {cadence && (
              <Badge
                tone={lowAcousticConfidence ? 'amber' : cadence.score.total >= 85 ? 'mint' : 'neutral'}
                className="ml-auto"
              >
                {lowAcousticConfidence ? 'LOW SNR CAUTION' : cadence.score.grade}
              </Badge>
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
      </Card>

      {/* 2. Speaking Pace */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <Tooltip content="Average words per minute across clip duration, plus peak 3-second rolling window WPM.">
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8] cursor-help">
                <Gauge className="h-3.5 w-3.5 text-[#F5A623]" aria-hidden="true" />
                Speaking Pace
                <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
              </span>
            </Tooltip>
            <span className="font-mono-tabular text-[10px] text-[#64748B]">IDEAL 130-160</span>
          </div>

          <div className="flex items-baseline gap-2">
            <motion.span
              key={cadence ? `wpm-${cadence.avgWpm}` : 'wpm-idle'}
              initial={{ opacity: 0.4, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={snappySpring}
              className={`font-mono-tabular text-3xl font-bold tracking-tight ${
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
            </motion.span>
            <span className="font-mono-tabular text-xs text-[#94A3B8]">WPM avg</span>
            {cadence && (
              <span className="ml-auto font-mono-tabular text-xs text-[#94A3B8]">
                Peak <strong className="text-[#F8FAFC]">{cadence.peakWpm}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Pace ideal band gauge with spring marker */}
        <div className="mt-3 space-y-1.5">
          <div className="relative h-2 rounded-full bg-[#1C232E] overflow-hidden border border-[#232B36]">
            <div
              className="absolute top-0 bottom-0 bg-[#2EE6A6]/30 border-x border-[#2EE6A6]/75"
              style={{ left: `${idealLeftPct}%`, width: `${idealWidthPct}%` }}
            />
            {cadence && (
              <motion.div
                initial={false}
                animate={{ left: `${wpmPct}%` }}
                transition={smoothSpring}
                className="absolute top-0 bottom-0 w-1.5 -ml-0.5 rounded-full bg-[#F8FAFC] shadow-[0_0_6px_rgba(255,255,255,0.65)]"
              />
            )}
          </div>
          <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#64748B]">
            <span>80</span>
            <span>130–160 ideal</span>
            <span>250 WPM</span>
          </div>
        </div>
      </Card>

      {/* 3. Filler Density */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <Tooltip content="Lexical fillers detected per minute (um, uh, like, basically, actually, you know, sort of, kind of).">
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8] cursor-help">
                <MessageSquareWarning className="h-3.5 w-3.5 text-[#FF5A67]" aria-hidden="true" />
                Filler Density
                <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
              </span>
            </Tooltip>
            {cadence && (
              <Badge tone={cadence.fillers.length > 0 ? 'coral' : 'mint'}>
                {cadence.fillers.length} TOTAL
              </Badge>
            )}
          </div>

          <div className="flex items-baseline gap-2">
            <motion.span
              key={cadence ? `fillers-${cadence.fillersPerMin}` : 'fillers-idle'}
              initial={{ opacity: 0.4, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={snappySpring}
              className={`font-mono-tabular text-3xl font-bold tracking-tight ${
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
            </motion.span>
            <span className="font-mono-tabular text-xs text-[#94A3B8]">/ min</span>
          </div>

          {cadence && cadence.topFillerCounts.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1">
              {cadence.topFillerCounts.slice(0, 4).map((item) => (
                <Badge key={item.phrase} tone="coral">
                  {item.phrase} ×{item.count}
                </Badge>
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
      </Card>

      {/* 4. Pause & Pitch Expressiveness */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <Tooltip content="10th-to-90th percentile YIN fundamental frequency range in semitones. Spread below 3.5 st triggers monotone caution.">
              <span className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8] cursor-help">
                <AudioLines className="h-3.5 w-3.5 text-[#4CC9F0]" aria-hidden="true" />
                Pause &amp; Pitch
                <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
              </span>
            </Tooltip>
            {dsp?.pitchStats.monotoneWarning && <Badge tone="amber">MONOTONE</Badge>}
          </div>

          <div className="flex items-baseline gap-2">
            <motion.span
              key={dsp ? `pitch-${dsp.pitchStats.rangeSemitones.toFixed(1)}` : 'pitch-idle'}
              initial={{ opacity: 0.4, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={snappySpring}
              className="font-mono-tabular text-3xl font-bold tracking-tight text-[#4CC9F0]"
            >
              {dsp ? dsp.pitchStats.rangeSemitones.toFixed(1) : '--'}
            </motion.span>
            <span className="font-mono-tabular text-xs text-[#94A3B8]">semitones</span>
            {dsp?.pitchStats.medianHz && (
              <span className="ml-auto font-mono-tabular text-xs text-[#94A3B8]">
                {Math.round(dsp.pitchStats.medianHz)} Hz
              </span>
            )}
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5 pt-2.5 border-t border-[#232B36] font-mono-tabular text-[11px]">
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
      </Card>
    </section>
  );
}
