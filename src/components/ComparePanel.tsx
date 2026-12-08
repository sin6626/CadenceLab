import { motion } from 'motion/react';
import {
  ArrowLeftRight,
  BookmarkPlus,
  Loader2,
  PlayCircle,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { TakeSnapshot } from '../types';
import { computeTakeDelta } from '../lib/analysis/cadence';
import { Badge, Button, Card } from './ui';
import { panelMotionVariants, smoothSpring } from '../lib/motion';

interface ComparePanelProps {
  readonly canSaveCurrent: boolean;
  readonly currentTitle: string | null;
  readonly takeA: TakeSnapshot | null;
  readonly takeB: TakeSnapshot | null;
  readonly isRecording?: boolean;
  readonly quickDemoStep?: 'capturing-a' | 'capturing-b' | null;
  readonly onRunQuickDemo?: () => void;
  readonly onSaveTakeA: () => void;
  readonly onSaveTakeB: () => void;
  readonly onSwapTakes: () => void;
  readonly onClearTakes: () => void;
}

function TakeSummaryBox({
  slotLabel,
  tone,
  take,
  onSave,
  canSave,
}: {
  readonly slotLabel: string;
  readonly tone: 'amber' | 'mint';
  readonly take: TakeSnapshot | null;
  readonly onSave: () => void;
  readonly canSave: boolean;
}) {
  return (
    <Card variant="inset" className="p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <Badge tone={tone}>{slotLabel}</Badge>
        <Button variant="secondary" size="xs" onClick={onSave} disabled={!canSave}>
          <BookmarkPlus className="h-3.5 w-3.5 text-[#0F9D78]" aria-hidden="true" />
          Capture Current
        </Button>
      </div>

      {take ? (
        <div className="space-y-1.5">
          <div className="font-display text-sm font-semibold text-[#141518] truncate">
            {take.sourceTitle}
          </div>
          <div className="flex flex-wrap gap-3 font-mono-tabular text-xs text-[#4B505B]">
            <span>
              Score <strong className="text-[#141518]">{take.scoreTotal}</strong>
            </span>
            <span>{take.avgWpm} WPM</span>
            <span>{take.fillersPerMin.toFixed(1)} fillers/min</span>
            <span>{take.durationSec.toFixed(1)}s</span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#636976]">
          Empty slot. Run a sample or record a rehearsal take, then click &ldquo;Capture
          Current&rdquo;.
        </p>
      )}
    </Card>
  );
}

export function ComparePanel({
  canSaveCurrent,
  currentTitle,
  takeA,
  takeB,
  isRecording = false,
  quickDemoStep = null,
  onRunQuickDemo,
  onSaveTakeA,
  onSaveTakeB,
  onSwapTakes,
  onClearTakes,
}: ComparePanelProps) {
  const deltaRows = takeA && takeB ? computeTakeDelta(takeA, takeB) : [];
  const isRunningDemo = quickDemoStep !== null;

  return (
    <Card variant="elevated" className="p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEEBE3] pb-3.5">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#141518]">
            Take A vs Take B Rehearsal Delta
          </h3>
          <p className="text-xs text-[#4B505B] mt-0.5">
            Capture a baseline run (e.g., Rushed Pitch or Take 1), then capture your retry
            (e.g., Balanced Keynote or Take 2) to measure real delivery gains.
            {currentTitle ? ` Loaded: ${currentTitle}.` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="xs"
            onClick={onSwapTakes}
            disabled={!takeA && !takeB}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            Swap
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={onClearTakes}
            disabled={!takeA && !takeB}
            className="hover:text-[#B92B0C]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <TakeSummaryBox
          slotLabel="Take A · Baseline"
          tone="amber"
          take={takeA}
          onSave={onSaveTakeA}
          canSave={canSaveCurrent && !isRunningDemo}
        />
        <TakeSummaryBox
          slotLabel="Take B · Retry"
          tone="mint"
          take={takeB}
          onSave={onSaveTakeB}
          canSave={canSaveCurrent && !isRunningDemo}
        />
      </div>

      {deltaRows.length > 0 ? (
        <motion.div
          key={`${takeA?.id}-${takeB?.id}`}
          variants={panelMotionVariants}
          initial="initial"
          animate="animate"
          transition={smoothSpring}
          className="overflow-x-auto rounded-xl border border-[#E5E2D9]"
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#FAF9F5] border-b border-[#E5E2D9] text-xs font-medium text-[#4B505B]">
                <th className="py-2.5 px-4">Metric</th>
                <th className="py-2.5 px-4">Take A (Baseline)</th>
                <th className="py-2.5 px-4">Take B (Retry)</th>
                <th className="py-2.5 px-4 text-right">Delta (B − A)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEEBE3] font-mono-tabular text-xs bg-white">
              {deltaRows.map((row) => {
                const pillTone =
                  row.improved === true
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#06694E]'
                    : row.improved === false
                      ? 'border-[#F8C9B9] bg-[#FFF1EC] text-[#B92B0C]'
                      : 'border-[#E2DFD6] bg-[#F2F0EA] text-[#4B505B]';

                return (
                  <tr key={row.metric} className="hover:bg-[#FAF9F5] transition-colors">
                    <td className="py-3 px-4 font-sans text-[#141518] font-medium">
                      {row.metric}
                    </td>
                    <td className="py-3 px-4 text-[#636976]">{row.formattedA}</td>
                    <td className="py-3 px-4 text-[#141518] font-semibold">{row.formattedB}</td>
                    <td className="py-3 px-4 text-right">
                      <span
                        className={`inline-flex items-center justify-end gap-1 rounded-full border px-2.5 py-0.5 font-semibold ${pillTone}`}
                      >
                        {row.improved === true && (
                          <TrendingUp className="h-3 w-3" aria-hidden="true" />
                        )}
                        {row.improved === false && (
                          <TrendingDown className="h-3 w-3" aria-hidden="true" />
                        )}
                        {row.formattedDelta}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </motion.div>
      ) : (
        <div className="rounded-xl border border-dashed border-[#D8D4C9] bg-[#FAF9F5] p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
            <div className="space-y-1 max-w-xl">
              <h4 className="font-display text-sm font-semibold text-[#141518]">
                Measure real delivery progress across two takes
              </h4>
              <p className="text-xs text-[#4B505B] leading-relaxed">
                Capture any two runs manually above, or run the built-in two-take demo to execute
                real browser-local Whisper and Web Audio DSP on Rushed Startup Pitch followed by
                Balanced Keynote.
              </p>
            </div>

            {onRunQuickDemo && (
              <Button
                variant="primary"
                size="sm"
                onClick={onRunQuickDemo}
                disabled={isRunningDemo || isRecording}
                className="shrink-0 rounded-full px-4"
              >
                {isRunningDemo ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    {quickDemoStep === 'capturing-a'
                      ? 'Analyzing Take A (1/2)...'
                      : 'Analyzing Take B (2/2)...'}
                  </>
                ) : (
                  <>
                    <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Run Quick A/B Demo (Rushed vs. Balanced)
                  </>
                )}
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[#E8E5DC] text-xs">
            <div className="rounded-lg border border-[#EAE7DF] bg-white p-3.5 space-y-1">
              <div className="font-mono-tabular text-[11px] font-semibold text-[#06694E]">
                01 · Cadence &amp; Pace
              </div>
              <p className="text-[#4B505B] leading-relaxed">
                Tracks composite score delta, average WPM shift toward 130–160, and 3-second rush
                peak drop.
              </p>
            </div>
            <div className="rounded-lg border border-[#EAE7DF] bg-white p-3.5 space-y-1">
              <div className="font-mono-tabular text-[11px] font-semibold text-[#B92B0C]">
                02 · Fillers &amp; Stalls
              </div>
              <p className="text-[#4B505B] leading-relaxed">
                Compares verbal crutches per minute and dead-air stalls (&gt;2.0s) eliminated on
                your second take.
              </p>
            </div>
            <div className="rounded-lg border border-[#EAE7DF] bg-white p-3.5 space-y-1">
              <div className="font-mono-tabular text-[11px] font-semibold text-[#1D4ED8]">
                03 · Vocal Pitch Range
              </div>
              <p className="text-[#4B505B] leading-relaxed">
                Measures YIN F0 p10–p90 semitone expressiveness gains so monotone delivery becomes
                quantifiable.
              </p>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
