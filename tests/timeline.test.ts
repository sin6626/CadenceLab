import { describe, expect, it } from 'vitest';
import {
  computeRulerTickInterval,
  findWordAtTime,
  getVisibleRulerTicks,
} from '../src/lib/audio/timeline';
import type { TranscriptWord } from '../src/types';

function makeWord(index: number, text: string, startSec: number, endSec: number): TranscriptWord {
  return {
    index,
    text,
    normalized: text.toLowerCase(),
    startSec,
    endSec,
    isFiller: false,
    fillerId: null,
    paceZone: 'ideal',
  };
}

describe('DAW timeline layout & word lookup helpers', () => {
  it('picks wider ruler tick intervals on 375px mobile so rightmost labels never collide', () => {
    const mobileCanvasWidth = 343;
    const durationSec = 23.1;
    const interval = computeRulerTickInterval(durationSec, mobileCanvasWidth);
    expect(interval).toBeGreaterThanOrEqual(5);

    const ticks = getVisibleRulerTicks(durationSec, mobileCanvasWidth);
    expect(ticks.length).toBeGreaterThanOrEqual(3);

    // Every adjacent tick must have >= 75px separation and >= 48px right-edge margin
    for (let i = 1; i < ticks.length; i++) {
      const prevX = ((ticks[i - 1] ?? 0) / durationSec) * mobileCanvasWidth;
      const curX = ((ticks[i] ?? 0) / durationSec) * mobileCanvasWidth;
      expect(curX - prevX).toBeGreaterThanOrEqual(75);
      expect(curX + 48).toBeLessThanOrEqual(mobileCanvasWidth);
    }
  });

  it('uses finer ticks on desktop viewports while maintaining clean spacing', () => {
    const desktopCanvasWidth = 1380;
    const durationSec = 23.1;
    const interval = computeRulerTickInterval(durationSec, desktopCanvasWidth);
    expect(interval).toBeLessThanOrEqual(3);

    const ticks = getVisibleRulerTicks(durationSec, desktopCanvasWidth);
    expect(ticks[0]).toBe(0);
    expect(ticks.length).toBeGreaterThanOrEqual(7);
  });

  it('binary-searches active transcript words across boundaries and silence gaps', () => {
    const words: TranscriptWord[] = [
      makeWord(0, 'Hello', 0.2, 0.55),
      makeWord(1, 'local', 0.65, 1.0),
      makeWord(2, 'Whisper', 2.4, 2.95),
    ];

    expect(findWordAtTime(words, 0.1)).toBeNull();
    expect(findWordAtTime(words, 0.35)?.text).toBe('Hello');
    expect(findWordAtTime(words, 0.6)?.text).toBe('Hello'); // inside 0.08s trailing slack
    expect(findWordAtTime(words, 1.5)).toBeNull(); // inside long pause gap
    expect(findWordAtTime(words, 2.5)?.text).toBe('Whisper');
    expect(findWordAtTime(words, 3.5)).toBeNull();
  });
});
