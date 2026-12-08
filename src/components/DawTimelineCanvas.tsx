import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Play,
  Pause,
  RotateCcw,
  RefreshCw,
  AlertTriangle,
  Sparkles,
  Waves,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AcousticHesitation,
  AudioSource,
  CadenceAnalysis,
  DspAnalysis,
  FillerEvent,
  PaceZone,
  WhisperBackend,
  WhisperJobState,
} from '../types';
import { formatFillerLabel, formatTime } from '../lib/analysis/cadence';
import { findWordAtTime, getVisibleRulerTicks } from '../lib/audio/timeline';
import { Button, Card, Slider, Switch, Tooltip, type SwitchTone } from './ui';
import { snappySpring } from '../lib/motion';

interface DawTimelineCanvasProps {
  readonly audioRef: RefObject<HTMLAudioElement | null>;
  readonly source: AudioSource | null;
  readonly dsp: DspAnalysis | null;
  readonly cadence: CadenceAnalysis | null;
  readonly jobState: WhisperJobState;
  readonly isPlaying: boolean;
  readonly currentTimeSec: number;
  readonly playbackRate: number;
  readonly volume: number;
  readonly onTogglePlay: () => void;
  readonly onSeek: (sec: number, autoPlay?: boolean) => void;
  readonly onChangeRate: (rate: number) => void;
  readonly onChangeVolume: (vol: number) => void;
  readonly onRetryWhisper: (preferredBackend?: WhisperBackend) => void;
}

type TimelinePinHitbox =
  | {
      readonly kind: 'filler';
      readonly filler: FillerEvent;
      readonly x: number;
      readonly y: number;
    }
  | {
      readonly kind: 'hesitation';
      readonly hesitation: AcousticHesitation;
      readonly x: number;
      readonly y: number;
    };

function drawHollowDiamond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  fill: string,
  stroke: string,
  lineWidth: number,
) {
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx + radius, cy);
  ctx.lineTo(cx, cy + radius);
  ctx.lineTo(cx - radius, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

const PACE_COLORS: Record<PaceZone, string> = {
  slow: '#9CA3AF',
  ideal: '#0F9D78',
  fast: '#D97706',
  rush: '#E5481F',
};

const RATES = [0.75, 1, 1.25] as const;
const CANVAS_HEIGHT = 270;

function drawRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

export function DawTimelineCanvas({
  audioRef,
  source,
  dsp,
  cadence,
  jobState,
  isPlaying,
  currentTimeSec,
  playbackRate,
  volume,
  onTogglePlay,
  onSeek,
  onChangeRate,
  onChangeVolume,
  onRetryWhisper,
}: DawTimelineCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const playedWaveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pinHitboxesRef = useRef<TimelinePinHitbox[]>([]);
  const lastNonZeroVolRef = useRef(1);
  const playheadRafRef = useRef<number | null>(null);
  const renderDynamicRef = useRef<(playTimeSec: number) => void>(() => {});

  const [canvasWidth, setCanvasWidth] = useState(960);
  const [dpr, setDpr] = useState(() =>
    typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1,
  );
  const [showPitch, setShowPitch] = useState(true);
  const [showPace, setShowPace] = useState(true);
  const [showFillers, setShowFillers] = useState(true);
  const [showPauses, setShowPauses] = useState(true);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [hoveredPin, setHoveredPin] = useState<TimelinePinHitbox | null>(null);
  const [transcribeElapsedSec, setTranscribeElapsedSec] = useState(0);

  const durationSec = dsp?.durationSec ?? 0;

  useEffect(() => {
    if (jobState.status !== 'transcribing') {
      setTranscribeElapsedSec(0);
      return;
    }
    const updateElapsed = () => {
      setTranscribeElapsedSec(Math.max(0, (performance.now() - jobState.startedAt) / 1000));
    };
    updateElapsed();
    const timerId = window.setInterval(updateElapsed, 100);
    return () => window.clearInterval(timerId);
  }, [jobState]);

  useEffect(() => {
    if (volume > 0.02) {
      lastNonZeroVolRef.current = volume;
    }
  }, [volume]);

  // Watch window.devicePixelRatio changes (e.g. moving between Retina and standard displays)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const rawDpr = window.devicePixelRatio || 1;
    const updateDpr = () => {
      const next = Math.min(2, window.devicePixelRatio || 1);
      setDpr((prev) => (prev === next ? prev : next));
    };
    const mq = window.matchMedia(`(resolution: ${rawDpr}dppx)`);
    mq.addEventListener('change', updateDpr);
    window.addEventListener('resize', updateDpr);
    return () => {
      mq.removeEventListener('change', updateDpr);
      window.removeEventListener('resize', updateDpr);
    };
  }, [dpr]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const nextWidth = Math.max(280, Math.floor(el.clientWidth));
      setCanvasWidth((prev) => (prev === nextWidth ? prev : nextWidth));
    };
    updateSize();
    const rafId = requestAnimationFrame(updateSize);

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  const pitchBounds = useMemo(() => {
    if (!dsp || dsp.pitchStats.p10Hz === null || dsp.pitchStats.p90Hz === null) {
      return { minHz: 85, maxHz: 300 };
    }
    const low = Math.max(70, Math.floor(dsp.pitchStats.p10Hz * 0.8));
    const high = Math.min(400, Math.ceil(dsp.pitchStats.p90Hz * 1.2));
    return { minHz: low, maxHz: Math.max(low + 60, high) };
  }, [dsp]);

  const layout = useMemo(() => {
    const paceTop = 10;
    const paceHeight = showPace ? 5 : 0;
    const pinLaneTop = showPace ? paceTop + paceHeight + 10 : 10;
    const pinLaneHeight = 26;
    const waveTop = pinLaneTop + pinLaneHeight;
    const rulerHeight = 28;
    const waveBottom = CANVAS_HEIGHT - rulerHeight;
    const waveHeight = Math.max(96, waveBottom - waveTop);
    const waveMidY = waveTop + waveHeight * 0.5;
    return {
      paceTop,
      paceHeight,
      pinLaneTop,
      pinLaneHeight,
      waveTop,
      rulerHeight,
      waveBottom,
      waveHeight,
      waveMidY,
    };
  }, [showPace]);

  // Pre-render all static layers onto offscreen canvases (recomputed only when layout/data/DPR changes)
  useEffect(() => {
    const pixelW = Math.round(canvasWidth * dpr);
    const pixelH = Math.round(CANVAS_HEIGHT * dpr);

    let staticCanvas = staticCanvasRef.current;
    if (!staticCanvas) {
      staticCanvas = document.createElement('canvas');
      staticCanvasRef.current = staticCanvas;
    }
    staticCanvas.width = pixelW;
    staticCanvas.height = pixelH;
    const sCtx = staticCanvas.getContext('2d');

    let playedCanvas = playedWaveCanvasRef.current;
    if (!playedCanvas) {
      playedCanvas = document.createElement('canvas');
      playedWaveCanvasRef.current = playedCanvas;
    }
    playedCanvas.width = pixelW;
    playedCanvas.height = pixelH;
    const pCtx = playedCanvas.getContext('2d');

    if (!sCtx || !pCtx) return;

    sCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pCtx.clearRect(0, 0, canvasWidth, CANVAS_HEIGHT);

    const { paceTop, paceHeight, pinLaneTop, waveTop, waveBottom, waveHeight, waveMidY } = layout;

    // 1. Recessed warm-stone acoustic bay (#F2F0EA) with delicate top inner-bevel shadow
    const bgGrad = sCtx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    bgGrad.addColorStop(0, '#F0EEE8');
    bgGrad.addColorStop(0.14, '#F3F1EB');
    bgGrad.addColorStop(1, '#EEEDE6');
    sCtx.fillStyle = bgGrad;
    sCtx.fillRect(0, 0, canvasWidth, CANVAS_HEIGHT);

    const topInsetGrad = sCtx.createLinearGradient(0, 0, 0, 10);
    topInsetGrad.addColorStop(0, 'rgba(20, 21, 24, 0.055)');
    topInsetGrad.addColorStop(1, 'rgba(20, 21, 24, 0)');
    sCtx.fillStyle = topInsetGrad;
    sCtx.fillRect(0, 0, canvasWidth, 10);

    // Subtle horizontal acoustic baselines
    sCtx.strokeStyle = 'rgba(20, 21, 24, 0.065)';
    sCtx.lineWidth = 1;
    sCtx.beginPath();
    sCtx.moveTo(0, Math.round(waveMidY) + 0.5);
    sCtx.lineTo(canvasWidth, Math.round(waveMidY) + 0.5);
    sCtx.moveTo(0, Math.round(waveBottom) + 0.5);
    sCtx.lineTo(canvasWidth, Math.round(waveBottom) + 0.5);
    sCtx.stroke();

    if (!dsp || durationSec <= 0) {
      sCtx.fillStyle = '#636976';
      sCtx.font = '12px "Plus Jakarta Sans", sans-serif';
      sCtx.textAlign = 'center';
      sCtx.fillText(
        'Select a built-in speech sample, record from your mic, or upload audio.',
        canvasWidth / 2,
        waveMidY - 4,
      );
      pinHitboxesRef.current = [];
      return;
    }

    const timeToX = (t: number) => (t / durationSec) * canvasWidth;

    // 2. Responsive ruler ticks (clean spacing on desktop and 375px mobile)
    const rulerTicks = getVisibleRulerTicks(durationSec, canvasWidth);
    sCtx.font = '500 10px "JetBrains Mono", monospace';
    sCtx.textAlign = 'left';
    for (const t of rulerTicks) {
      const x = Math.round(timeToX(t)) + 0.5;
      sCtx.strokeStyle = 'rgba(20, 21, 24, 0.05)';
      sCtx.beginPath();
      sCtx.moveTo(x, waveTop);
      sCtx.lineTo(x, waveBottom);
      sCtx.stroke();

      sCtx.fillStyle = '#636976';
      sCtx.fillText(formatTime(t), x + 4, CANVAS_HEIGHT - 9);
    }

    // 3. Slim 5px top pace heatmap ribbon
    if (showPace) {
      const stripPadX = 12;
      const stripW = Math.max(20, canvasWidth - stripPadX * 2);
      sCtx.save();
      sCtx.beginPath();
      sCtx.roundRect(stripPadX, paceTop, stripW, paceHeight, 3);
      sCtx.clip();

      sCtx.fillStyle = '#E2DFD6';
      sCtx.fillRect(stripPadX, paceTop, stripW, paceHeight);

      if (cadence && cadence.paceBuckets.length > 0) {
        const paceGrad = sCtx.createLinearGradient(stripPadX, 0, stripPadX + stripW, 0);
        for (const bucket of cadence.paceBuckets) {
          const midRatio = Math.max(
            0,
            Math.min(1, ((bucket.startSec + bucket.endSec) * 0.5) / durationSec),
          );
          paceGrad.addColorStop(midRatio, PACE_COLORS[bucket.zone]);
        }
        sCtx.fillStyle = paceGrad;
        sCtx.fillRect(stripPadX, paceTop, stripW, paceHeight);
      }
      sCtx.restore();
    }

    // 4. Pause & dead-air stall highlight bands
    if (showPauses) {
      for (const pause of dsp.pauses) {
        const x1 = timeToX(pause.startSec);
        const x2 = timeToX(pause.endSec);
        const w = Math.max(3, x2 - x1);
        const isStall = pause.kind === 'stall';

        sCtx.fillStyle = isStall ? 'rgba(229, 72, 31, 0.095)' : 'rgba(15, 157, 120, 0.09)';
        sCtx.beginPath();
        sCtx.roundRect(x1, waveTop + 2, w, waveHeight - 4, 8);
        sCtx.fill();

        sCtx.strokeStyle = isStall ? 'rgba(229, 72, 31, 0.34)' : 'rgba(15, 157, 120, 0.30)';
        sCtx.lineWidth = 1;
        sCtx.stroke();

        if (w >= 34) {
          const label = isStall
            ? `STALL ${pause.durationSec.toFixed(1)}s`
            : `${pause.durationSec.toFixed(1)}s`;
          sCtx.font = '600 9.5px "JetBrains Mono", monospace';
          const textW = sCtx.measureText(label).width;
          const pillW = Math.min(w - 6, textW + 10);
          const pillX = x1 + (w - pillW) * 0.5;
          const pillY = waveBottom - 20;

          if (pillW >= textW + 4) {
            sCtx.fillStyle = isStall ? 'rgba(255, 241, 236, 0.94)' : 'rgba(236, 253, 245, 0.94)';
            sCtx.beginPath();
            sCtx.roundRect(pillX, pillY, pillW, 14, 4);
            sCtx.fill();
          }

          sCtx.fillStyle = isStall ? '#B92B0C' : '#06694E';
          sCtx.textAlign = 'center';
          sCtx.fillText(label, x1 + w / 2, waveBottom - 9.5);
        }
      }
    }

    // 5. Rounded mirrored waveform bars: cool stone (#C5C2B8) unplayed, deep ink + emerald played
    const peaks = dsp.peaks;
    const binCount = peaks.length;
    const slotW = canvasWidth / binCount;
    const barW = Math.max(1.5, Math.min(3.6, slotW * 0.62));
    const barRadius = barW * 0.5;
    const maxAmpH = waveHeight * 0.43;

    const unplayedGrad = sCtx.createLinearGradient(0, waveTop, 0, waveBottom);
    unplayedGrad.addColorStop(0, '#B8B4A9');
    unplayedGrad.addColorStop(0.5, '#C8C5BB');
    unplayedGrad.addColorStop(1, '#B8B4A9');
    sCtx.fillStyle = unplayedGrad;

    // Deep architectural ink body (#181A1F) flaring cleanly into studio emerald (#0F9D78) at crests
    const playedGrad = pCtx.createLinearGradient(0, waveTop, 0, waveBottom);
    playedGrad.addColorStop(0, '#0F9D78');
    playedGrad.addColorStop(0.26, '#0E7B5F');
    playedGrad.addColorStop(0.5, '#181A1F');
    playedGrad.addColorStop(0.74, '#0E7B5F');
    playedGrad.addColorStop(1, '#0F9D78');
    pCtx.fillStyle = playedGrad;

    for (let i = 0; i < binCount; i++) {
      const peak = peaks[i] ?? 0;
      const x = i * slotW + (slotW - barW) * 0.5;
      const h = Math.max(2.5, peak * maxAmpH);
      drawRoundedBar(sCtx, x, waveMidY - h, barW, h * 2, barRadius);
      drawRoundedBar(pCtx, x, waveMidY - h, barW, h * 2, barRadius);
    }

    // 6. Precision Cobalt (#2563EB) YIN F0 pitch contour with light halo for razor clarity
    const drawPitchCurve = (targetCtx: CanvasRenderingContext2D, drawAxisLabels: boolean) => {
      if (!showPitch || dsp.pitchTrack.length === 0) return;
      const { minHz, maxHz } = pitchBounds;
      const hzSpan = Math.max(40, maxHz - minHz);
      const pitchPadTop = waveTop + 14;
      const pitchPadBottom = waveBottom - 20;
      const pitchH = pitchPadBottom - pitchPadTop;

      const traceSegments = () => {
        let drawing = false;
        let prevTime = -10;
        targetCtx.beginPath();

        for (const pt of dsp.pitchTrack) {
          if (pt.hz === null || pt.timeSec - prevTime > 0.28) {
            if (drawing) {
              targetCtx.stroke();
              targetCtx.beginPath();
              drawing = false;
            }
            if (pt.hz === null) continue;
          }

          const x = timeToX(pt.timeSec);
          const norm = Math.max(0, Math.min(1, (pt.hz - minHz) / hzSpan));
          const y = pitchPadBottom - norm * pitchH;

          if (!drawing) {
            targetCtx.moveTo(x, y);
            drawing = true;
          } else {
            targetCtx.lineTo(x, y);
          }
          prevTime = pt.timeSec;
        }
        if (drawing) {
          targetCtx.stroke();
        }
      };

      // Light protective paper halo so cobalt curve remains crisp over dark played bars
      targetCtx.save();
      targetCtx.strokeStyle = 'rgba(243, 241, 235, 0.90)';
      targetCtx.lineWidth = 4.2;
      targetCtx.lineJoin = 'round';
      targetCtx.lineCap = 'round';
      traceSegments();

      targetCtx.strokeStyle = '#2563EB';
      targetCtx.lineWidth = 2.1;
      traceSegments();
      targetCtx.restore();

      if (drawAxisLabels) {
        targetCtx.font = '600 10px "JetBrains Mono", monospace';
        targetCtx.textAlign = 'right';
        const labels = [
          { text: `${maxHz}Hz`, y: pitchPadTop + 7 },
          { text: `${minHz}Hz`, y: pitchPadBottom },
        ];
        for (const item of labels) {
          const w = targetCtx.measureText(item.text).width + 8;
          targetCtx.fillStyle = 'rgba(243, 241, 235, 0.88)';
          targetCtx.beginPath();
          targetCtx.roundRect(canvasWidth - w - 5, item.y - 10, w, 13, 4);
          targetCtx.fill();

          targetCtx.fillStyle = '#1D4ED8';
          targetCtx.fillText(item.text, canvasWidth - 9, item.y);
        }
      }
    };

    drawPitchCurve(sCtx, true);
    if (showPitch && dsp.pitchTrack.length > 0) {
      drawPitchCurve(pCtx, false);
    }

    // 7. Editorial red-pen filler pins + cross-modal amber hollow diamond acoustic hesitations
    const hitboxes: TimelinePinHitbox[] = [];
    if (showFillers && cadence) {
      type CombinedMarker =
        | { readonly kind: 'filler'; readonly startSec: number; readonly filler: FillerEvent }
        | {
            readonly kind: 'hesitation';
            readonly startSec: number;
            readonly hesitation: AcousticHesitation;
          };

      const markers: CombinedMarker[] = [
        ...cadence.fillers.map((filler) => ({
          kind: 'filler' as const,
          startSec: filler.startSec,
          filler,
        })),
        ...cadence.fusion.acousticHesitations.map((hesitation) => ({
          kind: 'hesitation' as const,
          startSec: hesitation.startSec,
          hesitation,
        })),
      ].sort((a, b) => a.startSec - b.startSec);

      let lastPinX = -100;
      let stagger = false;

      for (const marker of markers) {
        const x = Math.max(10, Math.min(canvasWidth - 10, timeToX(marker.startSec)));
        if (x - lastPinX < 18) {
          stagger = !stagger;
        } else {
          stagger = false;
        }
        lastPinX = x;

        const pinY = pinLaneTop + (stagger ? 17 : 8);

        if (marker.kind === 'filler') {
          sCtx.strokeStyle = 'rgba(229, 72, 31, 0.36)';
          sCtx.lineWidth = 1;
          sCtx.beginPath();
          sCtx.moveTo(x, pinY + 5);
          sCtx.lineTo(x, waveBottom);
          sCtx.stroke();

          sCtx.save();
          sCtx.shadowColor = 'rgba(229, 72, 31, 0.25)';
          sCtx.shadowBlur = 4;
          sCtx.fillStyle = '#E5481F';
          sCtx.beginPath();
          sCtx.arc(x, pinY, 4.4, 0, Math.PI * 2);
          sCtx.fill();
          sCtx.restore();

          sCtx.strokeStyle = '#FFFFFF';
          sCtx.lineWidth = 1.75;
          sCtx.beginPath();
          sCtx.arc(x, pinY, 4.4, 0, Math.PI * 2);
          sCtx.stroke();

          hitboxes.push({ kind: 'filler', filler: marker.filler, x, y: pinY });
        } else {
          sCtx.save();
          sCtx.strokeStyle = 'rgba(217, 119, 6, 0.42)';
          sCtx.lineWidth = 1;
          sCtx.setLineDash([2.5, 2.5]);
          sCtx.beginPath();
          sCtx.moveTo(x, pinY + 5.5);
          sCtx.lineTo(x, waveBottom);
          sCtx.stroke();
          sCtx.setLineDash([]);
          sCtx.restore();

          drawHollowDiamond(sCtx, x, pinY, 5.2, '#FAF9F5', '#D97706', 1.9);
          hitboxes.push({ kind: 'hesitation', hesitation: marker.hesitation, x, y: pinY });
        }
      }
    }
    pinHitboxesRef.current = hitboxes;
  }, [
    canvasWidth,
    dpr,
    dsp,
    cadence,
    durationSec,
    showPitch,
    showPace,
    showFillers,
    showPauses,
    pitchBounds,
    layout,
  ]);

  // Fast dynamic frame composite (O(1) drawImage blit + crisp playhead + hover hairline)
  const renderDynamicFrame = useCallback(
    (playTimeSec: number) => {
      const canvas = canvasRef.current;
      const staticCanvas = staticCanvasRef.current;
      const playedCanvas = playedWaveCanvasRef.current;
      if (!canvas || !staticCanvas || !playedCanvas) return;

      const pixelW = Math.round(canvasWidth * dpr);
      const pixelH = Math.round(CANVAS_HEIGHT * dpr);
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW;
        canvas.height = pixelH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(staticCanvas, 0, 0);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const { paceTop, paceHeight, waveTop, waveBottom, waveHeight } = layout;

      if (!dsp || durationSec <= 0) return;

      const playheadX = Math.max(0, Math.min(canvasWidth, (playTimeSec / durationSec) * canvasWidth));

      // Clip & composite played deep-ink + emerald waveform bars up to playheadX
      if (playheadX > 0.5) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, waveTop, playheadX, waveHeight);
        ctx.clip();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(playedCanvas, 0, 0);
        ctx.restore();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      // Highlight hovered filler or acoustic hesitation pin interactively
      if (hoveredPin && showFillers) {
        if (hoveredPin.kind === 'filler') {
          ctx.strokeStyle = 'rgba(229, 72, 31, 0.85)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(hoveredPin.x, hoveredPin.y + 6);
          ctx.lineTo(hoveredPin.x, waveBottom);
          ctx.stroke();

          ctx.fillStyle = '#C73814';
          ctx.beginPath();
          ctx.arc(hoveredPin.x, hoveredPin.y, 6, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          ctx.save();
          ctx.strokeStyle = 'rgba(217, 119, 6, 0.9)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 2]);
          ctx.beginPath();
          ctx.moveTo(hoveredPin.x, hoveredPin.y + 7);
          ctx.lineTo(hoveredPin.x, waveBottom);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();

          drawHollowDiamond(ctx, hoveredPin.x, hoveredPin.y, 6.8, '#FFFBEB', '#B45309', 2.2);
        }
      }

      // Hover crosshair hairline
      if (hoverX !== null && hoverX >= 0 && hoverX <= canvasWidth) {
        ctx.strokeStyle = 'rgba(20, 21, 24, 0.24)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hoverX, waveTop);
        ctx.lineTo(hoverX, waveBottom);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Tactile studio playhead needle (#141518 shaft + #E5481F top triangle cap)
      const needleTop = showPace ? paceTop + paceHeight + 3 : 7;
      const clampedPlayX = Math.max(1.5, Math.min(canvasWidth - 1.5, playheadX));

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(clampedPlayX, needleTop + 4);
      ctx.lineTo(clampedPlayX, waveBottom);
      ctx.stroke();

      ctx.strokeStyle = '#141518';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(clampedPlayX, needleTop);
      ctx.lineTo(clampedPlayX, waveBottom);
      ctx.stroke();

      ctx.fillStyle = '#E5481F';
      ctx.beginPath();
      ctx.moveTo(clampedPlayX - 5.5, needleTop);
      ctx.lineTo(clampedPlayX + 5.5, needleTop);
      ctx.lineTo(clampedPlayX, needleTop + 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
    [canvasWidth, dpr, dsp, durationSec, hoverX, hoveredPin, layout, showFillers, showPace],
  );

  renderDynamicRef.current = renderDynamicFrame;

  // Re-composite immediately whenever static cache, scrubbed time, DPR, or hover state changes
  useEffect(() => {
    const liveTime =
      isPlaying && audioRef.current ? audioRef.current.currentTime : currentTimeSec;
    renderDynamicFrame(liveTime);
  }, [
    renderDynamicFrame,
    currentTimeSec,
    isPlaying,
    audioRef,
    dsp,
    cadence,
    showPitch,
    showPace,
    showFillers,
    showPauses,
    canvasWidth,
    dpr,
  ]);

  // Native 60fps requestAnimationFrame loop solely inside Canvas while playing
  useEffect(() => {
    if (!isPlaying) {
      if (playheadRafRef.current !== null) {
        cancelAnimationFrame(playheadRafRef.current);
        playheadRafRef.current = null;
      }
      return;
    }

    const tick = () => {
      const t = audioRef.current?.currentTime ?? 0;
      renderDynamicRef.current(t);
      playheadRafRef.current = requestAnimationFrame(tick);
    };
    playheadRafRef.current = requestAnimationFrame(tick);

    return () => {
      if (playheadRafRef.current !== null) {
        cancelAnimationFrame(playheadRafRef.current);
        playheadRafRef.current = null;
      }
    };
  }, [isPlaying, audioRef]);

  const getPointerCoords = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(rect.width, clientX - rect.left)),
      y: clientY - rect.top,
      width: rect.width,
    };
  }, []);

  const findHitPin = useCallback((x: number, y: number): TimelinePinHitbox | null => {
    let best: TimelinePinHitbox | null = null;
    let bestDist = 14;
    for (const box of pinHitboxesRef.current) {
      const dist = Math.hypot(box.x - x, box.y - y);
      if (dist <= bestDist) {
        bestDist = dist;
        best = box;
      }
    }
    return best;
  }, []);

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const coords = getPointerCoords(event.clientX, event.clientY);
    if (!coords || durationSec <= 0) return;

    setHoverX(coords.x);
    const hit = findHitPin(coords.x, coords.y);
    setHoveredPin(hit);

    if (isScrubbing) {
      const targetSec = (coords.x / coords.width) * durationSec;
      onSeek(targetSec, false);
    }
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const coords = getPointerCoords(event.clientX, event.clientY);
    if (!coords || durationSec <= 0) return;

    const hit = findHitPin(coords.x, coords.y);
    if (hit) {
      const startSec = hit.kind === 'filler' ? hit.filler.startSec : hit.hesitation.startSec;
      const jumpSec = Math.max(0, startSec - 0.8);
      onSeek(jumpSec, true);
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    setIsScrubbing(true);
    const targetSec = (coords.x / coords.width) * durationSec;
    onSeek(targetSec, false);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (isScrubbing) {
      event.currentTarget.releasePointerCapture(event.pointerId);
      setIsScrubbing(false);
    }
  };

  const handlePointerLeave = () => {
    setHoverX(null);
    setHoveredPin(null);
    setIsScrubbing(false);
  };

  const toggleMute = () => {
    if (volume > 0.01) {
      onChangeVolume(0);
    } else {
      onChangeVolume(lastNonZeroVolRef.current || 1);
    }
  };

  // Hover HUD timestamp + word under cursor
  const hoverInspection = useMemo(() => {
    if (hoverX === null || durationSec <= 0) return null;
    const hoverTimeSec = Math.max(0, Math.min(durationSec, (hoverX / canvasWidth) * durationSec));
    const hoveredWord = cadence ? findWordAtTime(cadence.words, hoverTimeSec, 0.14) : null;
    return {
      x: hoverX,
      timeSec: hoverTimeSec,
      word: hoveredWord,
    };
  }, [hoverX, durationSec, canvasWidth, cadence]);

  const layerToggles: readonly {
    readonly id: string;
    readonly label: string;
    readonly checked: boolean;
    readonly tone: SwitchTone;
    readonly tip: string;
    readonly onChange: (checked: boolean) => void;
  }[] = [
    {
      id: 'layer-pace',
      label: 'Pace',
      checked: showPace,
      tone: 'mint',
      tip: 'Toggle rolling 3-second speaking pace heatmap strip (Ideal 110–165 WPM).',
      onChange: setShowPace,
    },
    {
      id: 'layer-pitch',
      label: 'Pitch F0',
      checked: showPitch,
      tone: 'cyan',
      tip: 'Toggle YIN fundamental frequency contour curve (Hz).',
      onChange: setShowPitch,
    },
    {
      id: 'layer-fillers',
      label: 'Fillers',
      checked: showFillers,
      tone: 'coral',
      tip: 'Toggle clickable filler word pins above the waveform.',
      onChange: setShowFillers,
    },
    {
      id: 'layer-pauses',
      label: 'Pauses',
      checked: showPauses,
      tone: 'amber',
      tip: 'Toggle deliberate pauses (0.8–2.0s) and dead-air stall (>2.0s) bands.',
      onChange: setShowPauses,
    },
  ];

  return (
    <Card variant="hero" aria-label="Diagnostic audio timeline" className="overflow-hidden">
      {/* Calm editorial studio transport bar */}
      <div className="border-b border-[#EAE7DF] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <Tooltip content={isPlaying ? 'Pause playback (Space)' : 'Play audio (Space)'}>
            <Button
              variant="primary"
              size="icon"
              onClick={onTogglePlay}
              disabled={!dsp}
              aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
              className="h-9.5 w-9.5 rounded-full"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
              )}
            </Button>
          </Tooltip>

          <Tooltip content="Rewind playhead to 0:00.0">
            <Button
              variant="surface"
              size="icon"
              onClick={() => onSeek(0, false)}
              disabled={!dsp}
              aria-label="Rewind to start"
              className="h-8 w-8 rounded-full"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#4B505B]" aria-hidden="true" />
            </Button>
          </Tooltip>

          {/* Crisp tabular timecode readout */}
          <div className="font-mono-tabular text-xs sm:text-[13px] text-[#141518] bg-[#F5F4EF] border border-[#E5E2D9] rounded-lg px-2.5 py-1.5 shadow-[inset_0_1px_2px_rgba(20,21,24,0.04)]">
            <span className="font-semibold">{formatTime(currentTimeSec)}</span>
            <span className="text-[#9CA2AF] mx-1.5">/</span>
            <span className="text-[#636976]">{formatTime(durationSec)}</span>
          </div>

          {/* Recessed playback speed segmented control */}
          <div
            className="inline-flex items-center rounded-lg border border-[#E2DFD6] bg-[#ECEAE3] p-0.5 shadow-[inset_0_1px_2px_rgba(20,21,24,0.05)]"
            role="group"
            aria-label="Playback speed"
          >
            {RATES.map((rate) => {
              const active = playbackRate === rate;
              return (
                <button
                  key={rate}
                  type="button"
                  onClick={() => onChangeRate(rate)}
                  aria-pressed={active}
                  className={`relative px-2 py-1 font-mono-tabular text-[11px] rounded-md transition-colors ${
                    active ? 'text-[#141518] font-semibold' : 'text-[#5F6572] hover:text-[#141518]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="playback-rate-pill"
                      transition={snappySpring}
                      className="absolute inset-0 rounded-md bg-white border border-[#E2DFD6] shadow-[0_1px_2px_rgba(20,21,24,0.08)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{rate}x</span>
                </button>
              );
            })}
          </div>

          {/* Output volume Radix Slider */}
          <div className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-[#E5E2D9] bg-[#F5F4EF] px-2.5 py-1.5">
            <Tooltip content={volume === 0 ? 'Unmute audio' : 'Mute audio'}>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
                className="text-[#4B505B] hover:text-[#141518] transition-colors"
              >
                {volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#E5481F]" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#0F9D78]" aria-hidden="true" />
                )}
              </button>
            </Tooltip>
            <div className="w-16">
              <Slider
                aria-label="Output volume"
                min={0}
                max={100}
                step={5}
                value={[Math.round(volume * 100)]}
                onValueChange={(vals) => {
                  const v = vals[0];
                  if (v !== undefined) onChangeVolume(v / 100);
                }}
              />
            </div>
            <span className="font-mono-tabular text-[10px] text-[#636976] w-7 text-right">
              {Math.round(volume * 100)}%
            </span>
          </div>

          {source && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-[#636976] truncate max-w-[220px] pl-1">
              <Waves className="h-3.5 w-3.5 text-[#2563EB] shrink-0" aria-hidden="true" />
              <span className="truncate font-medium text-[#141518]">{source.title}</span>
            </span>
          )}
        </div>

        {/* Accessible Braun-style Radix Switch layer toggles */}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5">
          {layerToggles.map((layer) => (
            <Tooltip key={layer.id} content={layer.tip}>
              <div className="inline-flex items-center gap-1.5">
                <Switch
                  id={layer.id}
                  checked={layer.checked}
                  tone={layer.tone}
                  onCheckedChange={layer.onChange}
                />
                <label
                  htmlFor={layer.id}
                  className={`cursor-pointer select-none text-xs font-medium transition-colors ${
                    layer.checked ? 'text-[#141518]' : 'text-[#636976]'
                  }`}
                >
                  {layer.label}
                </label>
              </div>
            </Tooltip>
          ))}
        </div>
      </div>

      {/* Stage 2 Whisper progress / error banner */}
      <AnimatePresence initial={false}>
        {(jobState.status === 'loading-model' ||
          jobState.status === 'transcribing' ||
          jobState.status === 'error') && (
          <motion.div
            key={jobState.status}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={snappySpring}
            className="overflow-hidden border-b border-[#EAE7DF] bg-[#FAF9F5]"
          >
            <div className="px-4 py-2.5">
              {jobState.status === 'loading-model' && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#A14B08] inline-flex items-center gap-1.5 font-medium">
                      <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#D97706]" aria-hidden="true" />
                      Downloading local Whisper model ({jobState.backend.toUpperCase()})
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#636976]">
                      {jobState.file} · {jobState.progressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#E5E2D9] overflow-hidden">
                    <div
                      className="h-full bg-[#D97706] transition-all duration-200 rounded-full"
                      style={{ width: `${Math.max(4, jobState.progressPct)}%` }}
                    />
                  </div>
                  {jobState.note && (
                    <p className="text-[11px] text-[#636976]">{jobState.note}</p>
                  )}
                </div>
              )}

              {jobState.status === 'transcribing' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#1D4ED8] inline-flex items-center gap-1.5 font-medium">
                    <Sparkles className="h-3.5 w-3.5 animate-pulse text-[#2563EB]" aria-hidden="true" />
                    Web Audio DSP ready · Running on-device Whisper alignment (
                    {jobState.backend.toUpperCase()})...
                  </span>
                  <span className="font-mono-tabular text-[11px] font-medium text-[#4B505B]">
                    Transcribing locally · {transcribeElapsedSec.toFixed(1)}s
                  </span>
                </div>
              )}

              {jobState.status === 'error' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#B92B0C] inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Whisper Worker Error: {jobState.message}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <Button variant="danger" size="xs" onClick={() => onRetryWhisper()}>
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      Retry
                    </Button>
                    <Button variant="secondary" size="xs" onClick={() => onRetryWhisper('wasm')}>
                      Use WASM q8
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recessed Light-Surface HiDPI Canvas 2D Acoustic Viewport */}
      <div ref={containerRef} className="relative w-full select-none bg-[#F2F0EA]">
        <canvas
          ref={canvasRef}
          style={{ width: `${canvasWidth}px`, height: `${CANVAS_HEIGHT}px` }}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          className={`block touch-none ${hoveredPin ? 'cursor-pointer' : 'cursor-crosshair'}`}
          aria-label="Interactive speech waveform, rolling pace heatmap, pitch contour, and filler word pins"
        />

        {/* Crisp dark-ink floating HUD readout for hovered filler/hesitation pin OR waveform timestamp + word */}
        {hoveredPin ? (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-lg border border-[#272A32] bg-[#141518] px-2.5 py-1.5 shadow-[0_12px_28px_-6px_rgba(20,21,24,0.42)]"
            style={{
              left: `${Math.max(120, Math.min(canvasWidth - 120, hoveredPin.x))}px`,
              top: `${Math.max(8, hoveredPin.y + 16)}px`,
            }}
          >
            {hoveredPin.kind === 'filler' ? (
              <>
                <div className="flex items-center gap-2 text-xs whitespace-nowrap">
                  <span className="font-semibold text-[#FF9B82] [word-spacing:0.12em]">
                    &ldquo;{formatFillerLabel(hoveredPin.filler.phrase)}&rdquo;
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#A8B0BC]">
                    {formatTime(hoveredPin.filler.startSec)}
                  </span>
                </div>
                <p className="text-[10px] text-[#A8B0BC] mt-0.5">Click pin to play from -0.8s</p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2 text-xs whitespace-nowrap">
                  <span className="font-semibold text-[#FCD34D]">Acoustic hesitation</span>
                  <span className="font-mono-tabular text-[11px] text-[#A8B0BC]">
                    {formatTime(hoveredPin.hesitation.startSec)}
                  </span>
                </div>
                <p className="font-mono-tabular text-[10px] text-[#D1D5DB] mt-0.5 whitespace-nowrap">
                  {hoveredPin.hesitation.durationSec.toFixed(2)}s · {hoveredPin.hesitation.medianHz}
                  Hz · un-transcribed by Whisper
                </p>
                <p className="text-[10px] text-[#A8B0BC] mt-0.5">Click diamond to play from -0.8s</p>
              </>
            )}
          </div>
        ) : (
          hoverInspection && (
            <div
              className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-lg border border-[#272A32] bg-[#141518] px-2.5 py-1 shadow-[0_10px_24px_-6px_rgba(20,21,24,0.38)]"
              style={{
                left: `${Math.max(76, Math.min(canvasWidth - 76, hoverInspection.x))}px`,
                top: '18px',
              }}
            >
              <div className="flex items-center gap-2 text-[11px] whitespace-nowrap">
                <span className="font-mono-tabular text-[#5EEAD4]">
                  {formatTime(hoverInspection.timeSec)}
                </span>
                {hoverInspection.word && (
                  <>
                    <span className="text-white/25">·</span>
                    <span
                      className={`font-medium ${
                        hoverInspection.word.isFiller ? 'text-[#FF9B82]' : 'text-white'
                      }`}
                    >
                      &ldquo;{hoverInspection.word.text}&rdquo;
                    </span>
                  </>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* Bottom signal legend & keyboard-accessible acoustic telemetry */}
      <div className="border-t border-[#EAE7DF] bg-[#FAF9F5] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#4B505B]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2.5 rounded-full bg-[#0F9D78]" /> Ideal 110–165 WPM
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2.5 rounded-full bg-[#D97706]" /> Fast 165–190
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2.5 rounded-full bg-[#E5481F]" /> Rush / Filler / Stall
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-[#2563EB]" /> Pitch F0 (YIN)
          </span>
          {cadence && cadence.fusion.acousticHesitations.length > 0 && (
            <span className="inline-flex items-center gap-1.5 text-[#A14B08] font-medium">
              <span
                className="inline-block h-2 w-2 rotate-45 border-[1.5px] border-[#D97706] bg-[#FAF9F5]"
                aria-hidden="true"
              />
              Acoustic hesitation ({cadence.fusion.acousticHesitations.length})
            </span>
          )}
        </div>

        {dsp && (
          <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[11px] text-[#636976]">
            <Tooltip content="Estimated speech-to-noise ratio (90th vs 12th percentile frame RMS). Clips under 14 dB degrade Whisper accuracy.">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[#ECEAE3] transition-colors text-[#636976]"
              >
                <span>SNR</span>
                <strong className={dsp.snrDb < 14 ? 'text-[#B45309]' : 'text-[#141518]'}>
                  {dsp.snrDb.toFixed(1)} dB
                </strong>
              </button>
            </Tooltip>
            <Tooltip content="Percentage of samples reaching >= 97% full-scale amplitude (mic clipping distortion).">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[#ECEAE3] transition-colors text-[#636976]"
              >
                <span>Clip</span>
                <strong className={dsp.clippingRatio > 0.005 ? 'text-[#B45309]' : 'text-[#141518]'}>
                  {(dsp.clippingRatio * 100).toFixed(2)}%
                </strong>
              </button>
            </Tooltip>
            <Tooltip content="Median voiced fundamental frequency estimated by YIN autocorrelation.">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-[#ECEAE3] transition-colors text-[#636976]"
              >
                <span>F0</span>
                <strong className="text-[#1D4ED8]">
                  {dsp.pitchStats.medianHz ? `${Math.round(dsp.pitchStats.medianHz)} Hz` : 'n/a'}
                </strong>
              </button>
            </Tooltip>
          </div>
        )}
      </div>
    </Card>
  );
}
