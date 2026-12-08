import { useState } from 'react';
import { motion } from 'motion/react';
import {
  Info,
  Gauge,
  MessageSquareWarning,
  AudioLines,
  Award,
  X,
  HelpCircle,
  CornerDownRight,
} from 'lucide-react';
import type { CadenceAnalysis, DspAnalysis, WhisperJobState } from '../types';
import { formatTime } from '../lib/analysis/cadence';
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
  readonly onSeek?: (sec: number, autoPlay?: boolean) => void;
}

const SCORE_ARC_PATH = 'M 14 70 A 56 56 0 0 1 126 70';

export function TelemetryCards({ dsp, cadence, jobState, onSeek }: TelemetryCardsProps) {
  const [formulaOpen, setFormulaOpen] = useState(false);

  const isWaitingAi =
    !cadence && (jobState.status === 'loading-model' || jobState.status === 'transcribing');
  const lowAcousticConfidence = Boolean(dsp && (dsp.snrDb < 14 || dsp.clippingRatio > 0.02));

  const scoreValue = cadence ? Math.max(0, Math.min(100, cadence.score.total)) : 0;
  const scoreStrokeColor = !cadence
    ? '#334155'
    : lowAcousticConfidence
      ? '#F59E0B'
      : cadence.score.total >= 85
        ? '#34D399'
        : cadence.score.total >= 70
          ? '#38BDF8'
          : cadence.score.total >= 55
            ? '#F59E0B'
            : '#FB7185';

  const scoreTone = !cadence
    ? 'text-[#64748B]'
    : lowAcousticConfidence
      ? 'text-[#FCD34D]'
      : cadence.score.total >= 85
        ? 'text-[#34D399]'
        : cadence.score.total >= 70
          ? 'text-[#38BDF8]'
          : cadence.score.total >= 55
            ? 'text-[#F59E0B]'
            : 'text-[#FB7185]';

  // Map WPM to 0-100% gauge range (80..260 WPM)
  const wpmPct = cadence
    ? Math.max(0, Math.min(100, ((cadence.avgWpm - 80) / (260 - 80)) * 100))
    : 0;
  const peakPct = cadence
    ? Math.max(0, Math.min(100, ((cadence.peakWpm - 80) / (260 - 80)) * 100))
    : 0;
  const idealLeftPct = ((130 - 80) / (260 - 80)) * 100;
  const idealWidthPct = ((160 - 130) / (260 - 80)) * 100;

  // Map Pitch p10Hz..p90Hz across 75..320 Hz spectrum
  const pitchMinScale = 75;
  const pitchMaxScale = 320;
  const mapHzPct = (hz: number) =>
    Math.max(0, Math.min(100, ((hz - pitchMinScale) / (pitchMaxScale - pitchMinScale)) * 100));
  const p10Pct = dsp?.pitchStats.p10Hz !== null && dsp?.pitchStats.p10Hz !== undefined ? mapHzPct(dsp.pitchStats.p10Hz) : 0;
  const p90Pct = dsp?.pitchStats.p90Hz !== null && dsp?.pitchStats.p90Hz !== undefined ? mapHzPct(dsp.pitchStats.p90Hz) : 0;
  const medianPct = dsp?.pitchStats.medianHz !== null && dsp?.pitchStats.medianHz !== undefined ? mapHzPct(dsp.pitchStats.medianHz) : 0;

  // First timestamp lookup for clickable filler-chip jumps
  const firstFillerByPhrase = new Map<string, number>();
  if (cadence) {
    for (const f of cadence.fillers) {
      if (!firstFillerByPhrase.has(f.phrase)) {
        firstFillerByPhrase.set(f.phrase, f.startSec);
      }
    }
  }

  return (
    <section
      aria-label="Telemetry metrics"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
    >
      {/* 1. Cadence Score with SVG Semi-Circular Radial Arc Gauge + Formula Popover */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8]">
              <Award className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
              Cadence score
            </span>

            <Popover open={formulaOpen} onOpenChange={setFormulaOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="surface"
                  size="xs"
                  className="h-6 px-2 text-[11px]"
                  aria-expanded={formulaOpen}
                >
                  <Info className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
                  Formula
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#F4F7FB]">
                    Transparent score weights
                  </span>
                  <PopoverClose
                    aria-label="Close formula breakdown"
                    className="rounded-md p-0.5 text-[#94A3B8] hover:text-white transition-colors"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </PopoverClose>
                </div>

                <div className="space-y-2.5 text-xs">
                  {[
                    { label: 'Speaking pace (35%)', val: cadence?.score.paceScore, color: '#34D399' },
                    { label: 'Filler cleanliness (30%)', val: cadence?.score.fillerScore, color: '#FB7185' },
                    { label: 'Pause & stall control (20%)', val: cadence?.score.pauseScore, color: '#F59E0B' },
                    { label: 'Pitch expressiveness (15%)', val: cadence?.score.expressivenessScore, color: '#38BDF8' },
                  ].map((row) => (
                    <div key={row.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[#CBD5E1]">
                        <span className="text-[#94A3B8]">{row.label}</span>
                        <span className="font-mono-tabular font-semibold">
                          {row.val !== undefined ? `${row.val}/100` : '--'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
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

                <p className="text-[11px] text-[#64748B] leading-snug pt-2 border-t border-white/[0.07]">
                  Deterministic weights over local DSP and Whisper timestamps. Zero opaque LLM
                  scoring.
                </p>
              </PopoverContent>
            </Popover>
          </div>

          {/* Semi-circular studio arc gauge */}
          <div className="flex items-center justify-between gap-3 mt-1">
            <div className="relative w-[124px] h-[72px] shrink-0">
              <svg
                viewBox="0 0 140 80"
                className="w-full h-full overflow-visible"
                aria-hidden="true"
              >
                <path
                  d={SCORE_ARC_PATH}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="9"
                  strokeLinecap="round"
                />
                <motion.path
                  d={SCORE_ARC_PATH}
                  fill="none"
                  stroke={scoreStrokeColor}
                  strokeWidth="9"
                  strokeLinecap="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: cadence ? scoreValue / 100 : 0 }}
                  transition={smoothSpring}
                  style={{
                    filter: cadence ? `drop-shadow(0 0 6px ${scoreStrokeColor}66)` : undefined,
                  }}
                />
              </svg>
              <div className="absolute inset-x-0 bottom-0.5 flex flex-col items-center">
                <motion.span
                  key={cadence ? `score-${cadence.score.total}` : 'score-idle'}
                  initial={{ opacity: 0.4, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={snappySpring}
                  className={`font-mono-tabular text-[26px] leading-none font-bold tracking-tight ${scoreTone}`}
                >
                  {cadence ? cadence.score.total : isWaitingAi ? '…' : '--'}
                </motion.span>
                <span className="font-mono-tabular text-[10px] text-[#64748B] mt-0.5">/ 100</span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1.5 min-w-0">
              {cadence && (
                <Badge
                  tone={
                    lowAcousticConfidence
                      ? 'amber'
                      : cadence.score.total >= 85
                        ? 'mint'
                        : cadence.score.total >= 70
                          ? 'cyan'
                          : 'neutral'
                  }
                >
                  {lowAcousticConfidence ? 'LOW SNR CAUTION' : cadence.score.grade}
                </Badge>
              )}
              <span className="text-[11px] text-[#64748B] text-right">
                {cadence
                  ? `${cadence.words.length} words analyzed`
                  : isWaitingAi
                    ? 'Running Whisper...'
                    : 'Waiting for audio'}
              </span>
            </div>
          </div>
        </div>

        <p className="mt-3 pt-2.5 border-t border-white/[0.06] text-xs text-[#94A3B8] leading-relaxed">
          {cadence
            ? lowAcousticConfidence && dsp
              ? `Low acoustic SNR (${dsp.snrDb.toFixed(1)} dB) degrades Whisper accuracy and masks soft fillers; inspect Failure Lab.`
              : (cadence.score.notes[0] ?? 'Balanced delivery across pace, pauses, and pitch.')
            : isWaitingAi
              ? 'Awaiting local Whisper alignment for composite score...'
              : 'Load or record speech to compute cadence telemetry.'}
        </p>
      </Card>

      {/* 2. Speaking Pace with Target-Zone Gauge */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <Tooltip content="Average words per minute across clip duration, plus peak 3-second rolling window WPM.">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] hover:text-[#E2E8F0] transition-colors rounded"
              >
                <Gauge className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
                <span>Speaking pace</span>
                <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
              </button>
            </Tooltip>
            <span className="font-mono-tabular text-[11px] text-[#64748B]">Target 130–160</span>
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
                    ? 'text-[#FB7185]'
                    : cadence.avgWpm > 165
                      ? 'text-[#F59E0B]'
                      : 'text-[#34D399]'
              }`}
            >
              {cadence ? cadence.avgWpm : isWaitingAi ? '…' : '--'}
            </motion.span>
            <span className="text-xs text-[#94A3B8]">WPM avg</span>
            {cadence && (
              <span className="ml-auto font-mono-tabular text-xs text-[#94A3B8]">
                Peak <strong className="text-[#F4F7FB]">{cadence.peakWpm}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Horizontal WPM target-zone gauge */}
        <div className="mt-4 space-y-2">
          <div className="relative h-2.5 rounded-full bg-[#0A0D14] border border-white/[0.07]">
            {/* Ideal 130–160 WPM studio band */}
            <div
              className="absolute top-0 bottom-0 rounded-full bg-[#34D399]/28 border border-[#34D399]/60"
              style={{ left: `${idealLeftPct}%`, width: `${idealWidthPct}%` }}
            />
            {/* Subtle Peak marker */}
            {cadence && (
              <div
                className="absolute top-0.5 bottom-0.5 w-1 -ml-0.5 rounded-full bg-[#F59E0B]/70"
                style={{ left: `${peakPct}%` }}
                aria-hidden="true"
              />
            )}
            {/* Luminous Avg marker */}
            {cadence && (
              <motion.div
                initial={false}
                animate={{ left: `${wpmPct}%` }}
                transition={smoothSpring}
                className="absolute top-1/2 -translate-y-1/2 -ml-1.5 h-3.5 w-3.5 rounded-full border-2 border-[#080A0F] bg-[#F4F7FB] shadow-[0_0_10px_rgba(244,247,251,0.75)]"
              />
            )}
          </div>
          <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#64748B]">
            <span>80</span>
            <span className="text-[#6EE7B7]">130–160 ideal</span>
            <span>260 WPM</span>
          </div>
        </div>
      </Card>

      {/* 3. Filler Density with Clickable Jump-to-Timestamp Chips */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <Tooltip content="Lexical fillers detected per minute (um, uh, like, basically, actually, you know, sort of, kind of). Click any chip to jump to its first occurrence.">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] hover:text-[#E2E8F0] transition-colors rounded"
              >
                <MessageSquareWarning className="h-3.5 w-3.5 text-[#FB7185]" aria-hidden="true" />
                <span>Filler density</span>
                <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
              </button>
            </Tooltip>
            {cadence && (
              <Badge tone={cadence.fillers.length > 0 ? 'coral' : 'mint'}>
                <span className="font-mono-tabular">{cadence.fillers.length}</span> total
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
                    ? 'text-[#34D399]'
                    : cadence.fillersPerMin <= 3
                      ? 'text-[#F59E0B]'
                      : 'text-[#FB7185]'
              }`}
            >
              {cadence ? cadence.fillersPerMin.toFixed(1) : isWaitingAi ? '…' : '--'}
            </motion.span>
            <span className="text-xs text-[#94A3B8]">/ min</span>
          </div>

          {cadence && cadence.topFillerCounts.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {cadence.topFillerCounts.slice(0, 4).map((item) => {
                const firstSec = firstFillerByPhrase.get(item.phrase);
                return (
                  <Tooltip
                    key={item.phrase}
                    content={
                      firstSec !== undefined
                        ? `Jump to first "${item.phrase}" at ${formatTime(firstSec)}`
                        : `Detected "${item.phrase}" ${item.count} times`
                    }
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (firstSec !== undefined && onSeek) {
                          onSeek(Math.max(0, firstSec - 0.8), true);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#FB7185]/30 bg-[#FB7185]/10 px-2 py-0.5 text-[11px] font-medium text-[#FDA4AF] hover:bg-[#FB7185]/22 hover:border-[#FB7185]/55 hover:text-[#FECDD3] transition-colors"
                    >
                      <CornerDownRight className="h-2.5 w-2.5 opacity-75" aria-hidden="true" />
                      <span>{item.phrase}</span>
                      <span className="font-mono-tabular opacity-85">×{item.count}</span>
                    </button>
                  </Tooltip>
                );
              })}
            </div>
          ) : (
            <p className="mt-3 text-xs text-[#94A3B8]">
              {cadence ? 'No lexical fillers detected in transcript.' : 'Pending transcript scan.'}
            </p>
          )}
        </div>

        <p className="mt-3 pt-2 border-t border-white/[0.06] text-[11px] text-[#64748B] leading-snug">
          {cadence && cadence.topFillerCounts.length > 0
            ? 'Click any chip to jump directly to its first timestamp.'
            : 'Whisper can smooth soft hesitations; inspect pause bands alongside text.'}
        </p>
      </Card>

      {/* 4. Pause & Pitch Expressiveness with Hz / Semitone Spectrum Bar */}
      <Card className="p-4 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <Tooltip content="10th-to-90th percentile YIN fundamental frequency range in semitones. Spread below 3.5 st triggers monotone caution.">
              <button
                type="button"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#94A3B8] hover:text-[#E2E8F0] transition-colors rounded"
              >
                <AudioLines className="h-3.5 w-3.5 text-[#38BDF8]" aria-hidden="true" />
                <span>Pause &amp; pitch</span>
                <HelpCircle className="h-3 w-3 text-[#475569]" aria-hidden="true" />
              </button>
            </Tooltip>
            {dsp?.pitchStats.monotoneWarning && <Badge tone="amber">Monotone</Badge>}
          </div>

          <div className="flex items-baseline gap-2">
            <motion.span
              key={dsp ? `pitch-${dsp.pitchStats.rangeSemitones.toFixed(1)}` : 'pitch-idle'}
              initial={{ opacity: 0.4, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={snappySpring}
              className="font-mono-tabular text-3xl font-bold tracking-tight text-[#38BDF8]"
            >
              {dsp ? dsp.pitchStats.rangeSemitones.toFixed(1) : '--'}
            </motion.span>
            <span className="text-xs text-[#94A3B8]">semitones</span>
            {dsp?.pitchStats.medianHz && (
              <span className="ml-auto font-mono-tabular text-xs text-[#94A3B8]">
                {Math.round(dsp.pitchStats.medianHz)} Hz
              </span>
            )}
          </div>

          {/* Vocal F0 Hz / Semitone Spectrum Bar */}
          <div className="mt-3 space-y-1">
            <div className="relative h-2 rounded-full bg-[#0A0D14] border border-white/[0.07] overflow-hidden">
              {dsp && dsp.pitchStats.p10Hz !== null && dsp.pitchStats.p90Hz !== null && (
                <>
                  <motion.div
                    initial={false}
                    animate={{
                      left: `${p10Pct}%`,
                      width: `${Math.max(4, p90Pct - p10Pct)}%`,
                    }}
                    transition={smoothSpring}
                    className="absolute top-0 bottom-0 rounded-full bg-gradient-to-r from-[#34D399] to-[#38BDF8] opacity-85"
                  />
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-[#F4F7FB]"
                    style={{ left: `${medianPct}%` }}
                    aria-hidden="true"
                  />
                </>
              )}
            </div>
            <div className="flex items-center justify-between font-mono-tabular text-[10px] text-[#64748B]">
              <span>
                {dsp?.pitchStats.p10Hz ? `${Math.round(dsp.pitchStats.p10Hz)} Hz` : '75 Hz'}
              </span>
              <span>p10–p90 F0 range</span>
              <span>
                {dsp?.pitchStats.p90Hz ? `${Math.round(dsp.pitchStats.p90Hz)} Hz` : '320 Hz'}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 pt-2.5 border-t border-white/[0.06] text-xs">
          <div>
            <div className="text-[#64748B] text-[11px]">Pause %</div>
            <div className="font-mono-tabular text-[#E2E8F0] font-semibold">
              {dsp ? `${(dsp.pauseRatio * 100).toFixed(0)}%` : '--'}
            </div>
          </div>
          <div>
            <div className="text-[#64748B] text-[11px]">Deliberate</div>
            <div className="font-mono-tabular text-[#34D399] font-semibold">
              {dsp ? dsp.deliberatePauseCount : '--'}
            </div>
          </div>
          <div>
            <div className="text-[#64748B] text-[11px]">Stalls</div>
            <div
              className={`font-mono-tabular font-semibold ${
                dsp && dsp.stallCount > 0 ? 'text-[#FB7185]' : 'text-[#E2E8F0]'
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
