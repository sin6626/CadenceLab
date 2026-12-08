import type { TranscriptWord } from '../../types';

const RULER_STEPS_SEC = [1, 2, 3, 5, 6, 10, 15, 20, 30, 60, 120] as const;

/**
 * Select a clean ruler tick interval (seconds) so formatted timecode labels
 * (e.g. "0:18.0") never crowd or overlap on desktop or 375px mobile viewports.
 */
export function computeRulerTickInterval(durationSec: number, canvasWidth: number): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 5;
  const safeWidth = Math.max(240, canvasWidth);
  const isCompact = safeWidth < 480;
  const minPxPerTick = isCompact ? 86 : 108;

  for (const step of RULER_STEPS_SEC) {
    if (isCompact && durationSec >= 15 && step < 5) {
      continue;
    }
    const px = (step / durationSec) * safeWidth;
    if (px >= minPxPerTick) {
      return step;
    }
  }
  return RULER_STEPS_SEC[RULER_STEPS_SEC.length - 1] ?? 120;
}

/**
 * Compute visible ruler tick timestamps while omitting trailing ticks whose
 * formatted label would collide with the right edge of the canvas.
 */
export function getVisibleRulerTicks(
  durationSec: number,
  canvasWidth: number,
  labelReservePx = 48,
): readonly number[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || canvasWidth <= 0) {
    return [];
  }
  const interval = computeRulerTickInterval(durationSec, canvasWidth);
  const ticks: number[] = [];
  for (let t = 0; t <= durationSec + 0.001; t += interval) {
    const x = (t / durationSec) * canvasWidth;
    if (t === 0 || x + labelReservePx <= canvasWidth) {
      ticks.push(Number(t.toFixed(2)));
    }
  }
  return ticks;
}

/**
 * Binary-search the word active at `timeSec` (inclusive of a small trailing
 * highlight window) for both Canvas hover HUD inspection and playback sync.
 */
export function findWordAtTime(
  words: readonly TranscriptWord[],
  timeSec: number,
  trailingSlackSec = 0.08,
): TranscriptWord | null {
  if (words.length === 0 || !Number.isFinite(timeSec) || timeSec < 0) {
    return null;
  }

  let lo = 0;
  let hi = words.length - 1;
  let candidate = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const w = words[mid];
    if (!w) break;
    if (w.startSec <= timeSec) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (candidate < 0) return null;
  const word = words[candidate];
  if (!word) return null;
  if (timeSec <= word.endSec + trailingSlackSec) {
    return word;
  }
  return null;
}
