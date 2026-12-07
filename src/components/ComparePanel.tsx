import { ArrowLeftRight, BookmarkPlus, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import type { TakeSnapshot } from '../types';
import { computeTakeDelta } from '../lib/analysis/cadence';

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
  accent,
  take,
  onSave,
  canSave,
}: {
  readonly slotLabel: string;
  readonly accent: string;
  readonly take: TakeSnapshot | null;
  readonly onSave: () => void;
  readonly canSave: boolean;
}) {
  return (
    <div className="rounded-lg border border-[#232A34] bg-[#0E1116] p-4 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span
          className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider"
          style={{ color: accent }}
        >
          {slotLabel}
        </span>
        <button
          type="button"
          onClick={onSave}
          disabled={!canSave}
          className="inline-flex items-center gap-1 rounded border border-[#323C4A] bg-[#181E26] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E2E8F0] hover:border-[#2EE6A6] disabled:opacity-40 transition-colors"
        >
          <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
          Capture Current
        </button>
      </div>

      {take ? (
        <div className="space-y-1">
          <div className="font-display text-sm font-semibold text-[#F1F5F9] truncate">
            {take.sourceTitle}
          </div>
          <div className="flex flex-wrap gap-3 font-mono-tabular text-xs text-[#94A3B8]">
            <span>Score: {take.scoreTotal}</span>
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
    </div>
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
    <div className="panel-elevated rounded-lg p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232A34] pb-3">
        <div>
          <h3 className="font-display text-sm font-semibold text-[#F1F5F9]">
            Take A vs Take B Rehearsal Delta
          </h3>
          <p className="text-xs text-[#94A3B8]">
            Capture a baseline run (e.g., Rushed Pitch or Take 1), then capture your retry
            (e.g., Balanced Keynote or Take 2) to measure real delivery gains.
            {currentTitle ? ` Current loaded: ${currentTitle}.` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSwapTakes}
            disabled={!takeA && !takeB}
            className="inline-flex items-center gap-1 rounded border border-[#323C4A] bg-[#13171D] px-2.5 py-1 font-mono-tabular text-[11px] text-[#E2E8F0] hover:border-[#4CC9F0] disabled:opacity-40"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            Swap
          </button>
          <button
            type="button"
            onClick={onClearTakes}
            disabled={!takeA && !takeB}
            className="inline-flex items-center gap-1 rounded border border-[#323C4A] bg-[#13171D] px-2.5 py-1 font-mono-tabular text-[11px] text-[#94A3B8] hover:text-[#FF5A67] hover:border-[#FF5A67]/50 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <TakeSummaryBox
          slotLabel="Take A · Baseline"
          accent="#F5A623"
          take={takeA}
          onSave={onSaveTakeA}
          canSave={canSaveCurrent}
        />
        <TakeSummaryBox
          slotLabel="Take B · Retry"
          accent="#2EE6A6"
          take={takeB}
          onSave={onSaveTakeB}
          canSave={canSaveCurrent}
        />
      </div>

      {deltaRows.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-[#232A34]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0E1116] border-b border-[#232A34] font-mono-tabular text-[11px] uppercase tracking-wider text-[#94A3B8]">
                <th className="py-2.5 px-3">Metric</th>
                <th className="py-2.5 px-3">Take A (Baseline)</th>
                <th className="py-2.5 px-3">Take B (Retry)</th>
                <th className="py-2.5 px-3 text-right">Delta (B - A)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232A34] font-mono-tabular text-xs">
              {deltaRows.map((row) => {
                const deltaColor =
                  row.improved === true
                    ? 'text-[#2EE6A6]'
                    : row.improved === false
                      ? 'text-[#FF5A67]'
                      : 'text-[#94A3B8]';

                return (
                  <tr key={row.metric} className="bg-[#13171D]/60">
                    <td className="py-2.5 px-3 font-sans text-[#E2E8F0] font-medium">
                      {row.metric}
                    </td>
                    <td className="py-2.5 px-3 text-[#94A3B8]">{row.formattedA}</td>
                    <td className="py-2.5 px-3 text-[#F1F5F9] font-semibold">{row.formattedB}</td>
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
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-[#2A3340] bg-[#0E1116]/60 p-5 text-center text-xs text-[#94A3B8]">
          Save both Take A and Take B to compute side-by-side cadence deltas.
        </div>
      )}
    </div>
  );
}
