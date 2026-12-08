import { motion } from 'motion/react';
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
        <Button variant="secondary" size="xs" onClick={onSave} disabled={!canSave}>
          <BookmarkPlus className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
          Capture Current
        </Button>
      </div>

      {take ? (
        <div className="space-y-1.5">
          <div className="font-display text-sm font-semibold text-[#F4F7FB] truncate">
            {take.sourceTitle}
          </div>
          <div className="flex flex-wrap gap-3 font-mono-tabular text-xs text-[#94A3B8]">
            <span>
              Score <strong className="text-[#F4F7FB]">{take.scoreTotal}</strong>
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
    <Card variant="elevated" className="p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3.5">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#F4F7FB]">
            Take A vs Take B Rehearsal Delta
          </h3>
          <p className="text-xs text-[#94A3B8] mt-0.5">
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
            className="hover:text-[#FDA4AF]"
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

      {deltaRows.length > 0 ? (
        <motion.div
          key={`${takeA?.id}-${takeB?.id}`}
          variants={panelMotionVariants}
          initial="initial"
          animate="animate"
          transition={smoothSpring}
          className="overflow-x-auto rounded-xl border border-white/[0.07]"
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0B0E15] border-b border-white/[0.07] text-xs font-medium text-[#94A3B8]">
                <th className="py-2.5 px-3.5">Metric</th>
                <th className="py-2.5 px-3.5">Take A (Baseline)</th>
                <th className="py-2.5 px-3.5">Take B (Retry)</th>
                <th className="py-2.5 px-3.5 text-right">Delta (B − A)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06] font-mono-tabular text-xs">
              {deltaRows.map((row) => {
                const deltaColor =
                  row.improved === true
                    ? 'text-[#34D399]'
                    : row.improved === false
                      ? 'text-[#FB7185]'
                      : 'text-[#94A3B8]';

                return (
                  <tr
                    key={row.metric}
                    className="bg-[#111620]/60 hover:bg-white/[0.03] transition-colors"
                  >
                    <td className="py-2.5 px-3.5 font-sans text-[#E2E8F0] font-medium">
                      {row.metric}
                    </td>
                    <td className="py-2.5 px-3.5 text-[#94A3B8]">{row.formattedA}</td>
                    <td className="py-2.5 px-3.5 text-[#F4F7FB] font-semibold">{row.formattedB}</td>
                    <td className={`py-2.5 px-3.5 text-right font-semibold ${deltaColor}`}>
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
        <div className="rounded-xl border border-dashed border-white/[0.10] bg-[#0B0E15]/60 p-6 text-center text-xs text-[#94A3B8]">
          Save both Take A and Take B to compute side-by-side cadence deltas.
        </div>
      )}
    </Card>
  );
}
