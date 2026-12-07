import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeftRight, BookmarkPlus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import type { TakeSnapshot } from '../types';
import { computeTakeDelta } from '../lib/analysis/cadence';
import { Badge, Button, Card } from './ui';
import { panelMotionVariants, smoothSpring } from '../lib/motion';

interface ComparePanelProps {
  readonly canSaveCurrent: boolean;
  readonly currentTitle: string | null;
  readonly takeA: TakeSnapshot | null;
  readonly takeB: TakeSnapshot | null;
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
        <Button
          variant="secondary"
          size="xs"
          onClick={onSave}
          disabled={!canSave}
          className="font-mono-tabular"
        >
          <BookmarkPlus className="h-3.5 w-3.5 text-[#2EE6A6]" aria-hidden="true" />
          Capture Current
        </Button>
      </div>

      {take ? (
        <div className="space-y-1">
          <div className="font-display text-sm font-semibold text-[#F8FAFC] truncate">
            {take.sourceTitle}
          </div>
          <div className="flex flex-wrap gap-3 font-mono-tabular text-xs text-[#94A3B8]">
            <span>
              Score: <strong className="text-[#E2E8F0]">{take.scoreTotal}</strong>
            </span>
            <span>{take.avgWpm} WPM</span>
            <span>{take.fillersPerMin.toFixed(1)} fillers/min</span>
            <span>{take.durationSec.toFixed(1)}s</span>
          </div>
        </div>
      ) : (
        <p className="text-xs text-[#64748B]">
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
  onSaveTakeA,
  onSaveTakeB,
  onSwapTakes,
  onClearTakes,
}: ComparePanelProps) {
  const deltaRows = takeA && takeB ? computeTakeDelta(takeA, takeB) : [];

  return (
    <Card variant="elevated" className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232B36] pb-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
            Take A vs Take B Rehearsal Delta
          </h3>
          <p className="text-xs text-[#94A3B8]">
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
            className="font-mono-tabular"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            Swap
          </Button>
          <Button
            variant="ghost"
            size="xs"
            onClick={onClearTakes}
            disabled={!takeA && !takeB}
            className="font-mono-tabular hover:text-[#FF7A85]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <TakeSummaryBox
          slotLabel="Take A · Baseline"
          tone="amber"
          take={takeA}
          onSave={onSaveTakeA}
          canSave={canSaveCurrent}
        />
        <TakeSummaryBox
          slotLabel="Take B · Retry"
          tone="mint"
          take={takeB}
          onSave={onSaveTakeB}
          canSave={canSaveCurrent}
        />
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {deltaRows.length > 0 ? (
          <motion.div
            key={`${takeA?.id}-${takeB?.id}`}
            variants={panelMotionVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={smoothSpring}
            className="overflow-x-auto rounded-lg border border-[#232B36]"
          >
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0D1016] border-b border-[#232B36] font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8]">
                  <th className="py-2.5 px-3">Metric</th>
                  <th className="py-2.5 px-3">Take A (Baseline)</th>
                  <th className="py-2.5 px-3">Take B (Retry)</th>
                  <th className="py-2.5 px-3 text-right">Delta (B - A)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232B36] font-mono-tabular text-xs">
                {deltaRows.map((row) => {
                  const deltaColor =
                    row.improved === true
                      ? 'text-[#2EE6A6]'
                      : row.improved === false
                        ? 'text-[#FF5A67]'
                        : 'text-[#94A3B8]';

                  return (
                    <tr key={row.metric} className="bg-[#12171F]/70 hover:bg-[#171E28] transition-colors">
                      <td className="py-2.5 px-3 font-sans text-[#E2E8F0] font-medium">
                        {row.metric}
                      </td>
                      <td className="py-2.5 px-3 text-[#94A3B8]">{row.formattedA}</td>
                      <td className="py-2.5 px-3 text-[#F8FAFC] font-semibold">{row.formattedB}</td>
                      <td className={`py-2.5 px-3 text-right font-semibold ${deltaColor}`}>
                        <span className="inline-flex items-center justify-end gap-1">
                          {row.improved === true && (
                            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {row.improved === false && (
                            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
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
          <motion.div
            key="empty-compare"
            variants={panelMotionVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={smoothSpring}
            className="rounded-lg border border-dashed border-[#2A3340] bg-[#0D1016]/60 p-5 text-center text-xs text-[#94A3B8]"
          >
            Save both Take A and Take B to compute side-by-side cadence deltas.
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
