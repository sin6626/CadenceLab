import type { ProgressInfo } from '@huggingface/transformers';

const CONFIG_PHASE_MAX_PCT = 5;
const WEIGHT_FILE_MIN_BYTES = 50_000;

interface TrackedFile {
  loaded: number;
  total: number;
  isWeight: boolean;
}

function isWeightFile(file: string, total?: number): boolean {
  if (file.toLowerCase().endsWith('.onnx')) return true;
  return typeof total === 'number' && total > WEIGHT_FILE_MIN_BYTES;
}

export interface MonotonicProgressResult {
  readonly progressPct: number;
  readonly file: string;
  readonly shouldEmit: boolean;
}

/**
 * Computes a strictly monotonic 0-99% model download progress readout.
 * Small JSON/tokenizer config files are capped at 5% so cold-load progress
 * never surges to 99% on tiny manifests and then snaps backward when large
 * .onnx weights begin streaming.
 */
export function createMonotonicProgressCalculator(initialPct: number = 2) {
  const files = new Map<string, TrackedFile>();
  let highestPct = Math.max(0, Math.min(99, Math.round(initialPct)));
  let lastReportedPct = -1;
  let lastReportedFile = '';

  return (info: ProgressInfo): MonotonicProgressResult | null => {
    if (!('file' in info) || typeof info.file !== 'string' || info.file.length === 0) {
      return null;
    }

    const file = info.file;

    if (info.status === 'initiate') {
      if (!files.has(file)) {
        files.set(file, {
          loaded: 0,
          total: 0,
          isWeight: isWeightFile(file),
        });
      }
      const nextPct = Math.max(highestPct, 2);
      highestPct = nextPct;
      const shouldEmit = nextPct !== lastReportedPct || file !== lastReportedFile;
      if (shouldEmit) {
        lastReportedPct = nextPct;
        lastReportedFile = file;
      }
      return { progressPct: nextPct, file, shouldEmit };
    }

    if (info.status === 'done') {
      const existing = files.get(file);
      if (existing) {
        existing.loaded = existing.total;
      }
      return null;
    }

    if (info.status !== 'progress') {
      return null;
    }

    const loaded = typeof info.loaded === 'number' && Number.isFinite(info.loaded) ? Math.max(0, info.loaded) : 0;
    const total = typeof info.total === 'number' && Number.isFinite(info.total) ? Math.max(0, info.total) : 0;
    const isWeight = isWeightFile(file, total);
    files.set(file, { loaded, total, isWeight });

    const allWeights = [...files.values()].filter((entry) => entry.isWeight);
    const sizedWeights = allWeights.filter((entry) => entry.total > 0);

    let computedPct: number;
    if (sizedWeights.length === 0) {
      // Only tiny JSON/tokenizer config files have reported so far: cap smoothly at 5%.
      let configLoaded = 0;
      let configTotal = 0;
      for (const entry of files.values()) {
        if (entry.total > 0) {
          configLoaded += Math.min(entry.loaded, entry.total);
          configTotal += entry.total;
        }
      }
      const ratio = configTotal > 0 ? configLoaded / configTotal : 0;
      computedPct = Math.min(CONFIG_PHASE_MAX_PCT, Math.max(3, Math.round(3 + ratio * 2)));
    } else {
      let sumLoaded = 0;
      let sumTotal = 0;
      for (const entry of sizedWeights) {
        sumLoaded += Math.min(entry.loaded, entry.total);
        sumTotal += entry.total;
      }
      // Estimate any initiated-but-unsized .onnx files using the average known weight size
      // so parallel/sequential encoder+decoder streams climb smoothly without stalling early.
      const unsizedCount = allWeights.length - sizedWeights.length;
      if (unsizedCount > 0) {
        const avgWeightSize = sumTotal / sizedWeights.length;
        sumTotal += unsizedCount * avgWeightSize;
      }
      const weightRatio = sumTotal > 0 ? sumLoaded / sumTotal : 0;
      computedPct = Math.min(99, Math.round(CONFIG_PHASE_MAX_PCT + weightRatio * (99 - CONFIG_PHASE_MAX_PCT)));
    }

    const monotonicPct = Math.min(99, Math.max(highestPct, computedPct));
    highestPct = monotonicPct;

    const shouldEmit = monotonicPct !== lastReportedPct;
    if (shouldEmit) {
      lastReportedPct = monotonicPct;
      lastReportedFile = file;
    }

    return { progressPct: monotonicPct, file, shouldEmit };
  };
}
