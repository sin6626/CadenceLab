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
  AudioSource,
  CadenceAnalysis,
  DspAnalysis,
  FillerEvent,
  PaceZone,
  WhisperBackend,
  WhisperJobState,
} from '../types';
import { formatTime } from '../lib/analysis/cadence';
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

interface PinHitbox {
  readonly filler: FillerEvent;
  readonly x: number;
  readonly y: number;
}

const PACE_COLORS: Record<PaceZone, string> = {
  slow: '#475569',
  ideal: '#34D399',
  fast: '#F59E0B',
  rush: '#FB7185',
};

const RATES = [0.75, 1, 1.25] as const;
const CANVAS_HEIGHT = 264;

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
  const pinHitboxesRef = useRef<PinHitbox[]>([]);
  const lastNonZeroVolRef = useRef(1);
  const playheadRafRef = useRef<number | null>(null);
  const renderDynamicRef = useRef<(playTimeSec: number) => void>(() => {});

  const [canvasWidth, setCanvasWidth] = useState(960);
  const [showPitch, setShowPitch] = useState(true);
  const [showPace, setShowPace] = useState(true);
  const [showFillers, setShowFillers] = useState(true);
  const [showPauses, setShowPauses] = useState(true);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [hoveredPin, setHoveredPin] = useState<PinHitbox | null>(null);

  const durationSec = dsp?.durationSec ?? 0;

  useEffect(() => {
    if (volume > 0.02) {
      lastNonZeroVolRef.current = volume;
    }
  }, [volume]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const nextWidth = Math.max(280, Math.floor(el.clientWidth));
      setCanvasWidth(nextWidth);
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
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
    const paceTop = 8;
    const paceHeight = showPace ? 8 : 0;
    const pinLaneTop = showPace ? paceTop + paceHeight + 8 : 8;
    const pinLaneHeight = 24;
    const waveTop = pinLaneTop + pinLaneHeight;
    const rulerHeight = 26;
    const waveBottom = CANVAS_HEIGHT - rulerHeight;
    const waveHeight = Math.max(90, waveBottom - waveTop);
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

  // Pre-render all static layers onto offscreen canvases (P1-1: never recomputed on 60fps playhead ticks)
  useEffect(() => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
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

    // 1. Recessed studio oscilloscope bed with subtle vertical gradient depth
    const bgGrad = sCtx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT);
    bgGrad.addColorStop(0, '#0A0D14');
    bgGrad.addColorStop(0.5, '#0C1018');
    bgGrad.addColorStop(1, '#090C12');
    sCtx.fillStyle = bgGrad;
    sCtx.fillRect(0, 0, canvasWidth, CANVAS_HEIGHT);

    // Subtle baseline guides
    sCtx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    sCtx.lineWidth = 1;
    sCtx.beginPath();
    sCtx.moveTo(0, waveMidY);
    sCtx.lineTo(canvasWidth, waveMidY);
    sCtx.moveTo(0, waveBottom);
    sCtx.lineTo(canvasWidth, waveBottom);
    sCtx.stroke();

    if (!dsp || durationSec <= 0) {
      sCtx.fillStyle = '#64748B';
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

    // 2. Responsive ruler ticks (P1-5: clean spacing on 375px mobile, zero right-edge collision)
    const rulerTicks = getVisibleRulerTicks(durationSec, canvasWidth);
    sCtx.font = '500 10px "JetBrains Mono", monospace';
    sCtx.textAlign = 'left';
    for (const t of rulerTicks) {
      const x = Math.round(timeToX(t)) + 0.5;
      sCtx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      sCtx.beginPath();
      sCtx.moveTo(x, waveTop);
      sCtx.lineTo(x, waveBottom);
      sCtx.stroke();

      sCtx.fillStyle = '#64748B';
      sCtx.fillText(formatTime(t), x + 4, CANVAS_HEIGHT - 8);
    }

    // 3. Smooth pace heatmap bar along top edge
    if (showPace) {
      const stripPadX = 10;
      const stripW = Math.max(20, canvasWidth - stripPadX * 2);
      sCtx.save();
      sCtx.beginPath();
      sCtx.roundRect(stripPadX, paceTop, stripW, paceHeight, 4);
      sCtx.clip();

      sCtx.fillStyle = 'rgba(255, 255, 255, 0.05)';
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
        sCtx.globalAlpha = 0.85;
        sCtx.fillStyle = paceGrad;
        sCtx.fillRect(stripPadX, paceTop, stripW, paceHeight);
        sCtx.globalAlpha = 1;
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

        sCtx.fillStyle = isStall ? 'rgba(251, 113, 133, 0.11)' : 'rgba(52, 211, 153, 0.075)';
        sCtx.beginPath();
        sCtx.roundRect(x1, waveTop + 2, w, waveHeight - 4, 6);
        sCtx.fill();

        sCtx.strokeStyle = isStall ? 'rgba(251, 113, 133, 0.42)' : 'rgba(52, 211, 153, 0.28)';
        sCtx.lineWidth = 1;
        sCtx.stroke();

        if (w >= 34) {
          sCtx.fillStyle = isStall ? '#FDA4AF' : '#6EE7B7';
          sCtx.font = '600 9px "JetBrains Mono", monospace';
          sCtx.textAlign = 'center';
          sCtx.fillText(
            isStall ? `STALL ${pause.durationSec.toFixed(1)}s` : `${pause.durationSec.toFixed(1)}s`,
            x1 + w / 2,
            waveBottom - 8,
          );
        }
      }
    }

    // 5. Rounded mirrored amplitude bars (unplayed titanium on staticCanvas, luminous emerald→cyan on playedCanvas)
    const peaks = dsp.peaks;
    const binCount = peaks.length;
    const slotW = canvasWidth / binCount;
    const barW = Math.max(1.5, Math.min(3.8, slotW * 0.64));
    const barRadius = barW * 0.5;
    const maxAmpH = waveHeight * 0.43;

    // Unplayed titanium-slate gradient (crisp studio silhouette at rest)
    const unplayedGrad = sCtx.createLinearGradient(0, waveTop, 0, waveBottom);
    unplayedGrad.addColorStop(0, 'rgba(180, 196, 218, 0.52)');
    unplayedGrad.addColorStop(0.5, 'rgba(148, 163, 184, 0.30)');
    unplayedGrad.addColorStop(1, 'rgba(180, 196, 218, 0.52)');
    sCtx.fillStyle = unplayedGrad;

    // Played luminous emerald-to-cyan gradient echoing CadenceLab's brand icon
    const playedGrad = pCtx.createLinearGradient(0, 0, canvasWidth, 0);
    playedGrad.addColorStop(0, '#34D399');
    playedGrad.addColorStop(0.55, '#22D3EE');
    playedGrad.addColorStop(1, '#38BDF8');
    pCtx.fillStyle = playedGrad;

    for (let i = 0; i < binCount; i++) {
      const peak = peaks[i] ?? 0;
      const x = i * slotW + (slotW - barW) * 0.5;
      const h = Math.max(2.5, peak * maxAmpH);
      drawRoundedBar(sCtx, x, waveMidY - h, barW, h * 2, barRadius);
      drawRoundedBar(pCtx, x, waveMidY - h, barW, h * 2, barRadius);
    }

    // 6. Glowing cyan YIN F0 pitch contour curve overlay (drawn onto staticCanvas AND playedCanvas so played clip doesn't hide curve!)
    const drawPitchCurve = (targetCtx: CanvasRenderingContext2D) => {
      if (!showPitch || dsp.pitchTrack.length === 0) return;
      const { minHz, maxHz } = pitchBounds;
      const hzSpan = Math.max(40, maxHz - minHz);
      const pitchPadTop = waveTop + 14;
      const pitchPadBottom = waveBottom - 18;
      const pitchH = pitchPadBottom - pitchPadTop;

      targetCtx.save();
      targetCtx.strokeStyle = '#38BDF8';
      targetCtx.lineWidth = 2;
      targetCtx.lineJoin = 'round';
      targetCtx.lineCap = 'round';
      targetCtx.shadowColor = 'rgba(56, 189, 248, 0.45)';
      targetCtx.shadowBlur = 6;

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
      targetCtx.restore();

      targetCtx.fillStyle = 'rgba(125, 211, 252, 0.82)';
      targetCtx.font = '500 10px "JetBrains Mono", monospace';
      targetCtx.textAlign = 'right';
      targetCtx.fillText(`${maxHz}Hz`, canvasWidth - 8, pitchPadTop + 8);
      targetCtx.fillText(`${minHz}Hz`, canvasWidth - 8, pitchPadBottom);
    };

    drawPitchCurve(sCtx);
    // Keep F0 contour crisp on top of played emerald-cyan bars too
    if (showPitch && dsp.pitchTrack.length > 0) {
      drawPitchCurve(pCtx);
    }

    // 7. Clickable Filler Word Pins (cached static pins + hitbox table)
    const hitboxes: PinHitbox[] = [];
    if (showFillers && cadence && cadence.fillers.length > 0) {
      let lastPinX = -100;
      let stagger = false;

      for (const filler of cadence.fillers) {
        const x = Math.max(10, Math.min(canvasWidth - 10, timeToX(filler.startSec)));
        if (x - lastPinX < 18) {
          stagger = !stagger;
        } else {
          stagger = false;
        }
        lastPinX = x;

        const pinY = pinLaneTop + (stagger ? 16 : 8);

        sCtx.strokeStyle = 'rgba(251, 113, 133, 0.32)';
        sCtx.lineWidth = 1;
        sCtx.beginPath();
        sCtx.moveTo(x, pinY + 5);
        sCtx.lineTo(x, waveBottom);
        sCtx.stroke();

        sCtx.fillStyle = '#FB7185';
        sCtx.beginPath();
        sCtx.arc(x, pinY, 4.2, 0, Math.PI * 2);
        sCtx.fill();

        sCtx.strokeStyle = '#0A0D14';
        sCtx.lineWidth = 1.5;
        sCtx.stroke();

        hitboxes.push({ filler, x, y: pinY });
      }
    }
    pinHitboxesRef.current = hitboxes;
  }, [
    canvasWidth,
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

  // Fast dynamic frame composite (P1-1: O(1) drawImage blit + playhead + hover hairline)
  const renderDynamicFrame = useCallback(
    (playTimeSec: number) => {
      const canvas = canvasRef.current;
      const staticCanvas = staticCanvasRef.current;
      const playedCanvas = playedWaveCanvasRef.current;
      if (!canvas || !staticCanvas || !playedCanvas) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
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

      // Clip & composite played emerald-cyan waveform bars up to playheadX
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

      // Highlight hovered filler pin interactively
      if (hoveredPin && showFillers) {
        ctx.strokeStyle = 'rgba(251, 113, 133, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(hoveredPin.x, hoveredPin.y + 6);
        ctx.lineTo(hoveredPin.x, waveBottom);
        ctx.stroke();

        ctx.fillStyle = '#FDA4AF';
        ctx.beginPath();
        ctx.arc(hoveredPin.x, hoveredPin.y, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#0A0D14';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Hover crosshair hairline
      if (hoverX !== null && hoverX >= 0 && hoverX <= canvasWidth) {
        ctx.strokeStyle = 'rgba(244, 247, 251, 0.25)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hoverX, waveTop);
        ctx.lineTo(hoverX, waveBottom);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Luminous studio playhead needle
      const needleTop = showPace ? paceTop + paceHeight + 2 : 6;
      const clampedPlayX = Math.max(1.5, Math.min(canvasWidth - 1.5, playheadX));

      ctx.save();
      ctx.shadowColor = 'rgba(52, 211, 153, 0.65)';
      ctx.shadowBlur = 10;
      ctx.strokeStyle = '#F4F7FB';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(clampedPlayX, needleTop);
      ctx.lineTo(clampedPlayX, waveBottom);
      ctx.stroke();

      ctx.fillStyle = '#34D399';
      ctx.beginPath();
      ctx.moveTo(clampedPlayX - 5, needleTop);
      ctx.lineTo(clampedPlayX + 5, needleTop);
      ctx.lineTo(clampedPlayX, needleTop + 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
    [canvasWidth, dsp, durationSec, hoverX, hoveredPin, layout, showFillers, showPace],
  );

  renderDynamicRef.current = renderDynamicFrame;

  // Re-composite immediately whenever static cache, scrubbed time, or hover state changes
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
  ]);

  // Native 60fps requestAnimationFrame loop solely inside Canvas while playing (P1-1)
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

  const findHitPin = useCallback((x: number, y: number): PinHitbox | null => {
    let best: PinHitbox | null = null;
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
      const jumpSec = Math.max(0, hit.filler.startSec - 0.8);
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
      {/* Tactile studio transport bar */}
      <div className="border-b border-white/[0.07] bg-[#0E131D]/95 px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <Tooltip content={isPlaying ? 'Pause playback (Space)' : 'Play audio (Space)'}>
            <Button
              variant="primary"
              size="icon"
              onClick={onTogglePlay}
              disabled={!dsp}
              aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
              className="rounded-full"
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
              <RotateCcw className="h-3.5 w-3.5 text-[#CBD5E1]" aria-hidden="true" />
            </Button>
          </Tooltip>

          {/* Crisp tabular timecode readout */}
          <div className="font-mono-tabular text-xs sm:text-[13px] text-[#F4F7FB] bg-[#090C12] border border-white/[0.08] rounded-lg px-2.5 py-1.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]">
            <span>{formatTime(currentTimeSec)}</span>
            <span className="text-[#475569] mx-1.5">/</span>
            <span className="text-[#94A3B8]">{formatTime(durationSec)}</span>
          </div>

          {/* Playback speed segmented control */}
          <div
            className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#090C12] p-0.5"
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
                    active ? 'text-[#F4F7FB] font-semibold' : 'text-[#64748B] hover:text-[#CBD5E1]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="playback-rate-pill"
                      transition={snappySpring}
                      className="absolute inset-0 rounded-md bg-[#1A2231] border border-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{rate}x</span>
                </button>
              );
            })}
          </div>

          {/* Output volume Radix Slider */}
          <div className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#090C12] px-2.5 py-1.5">
            <Tooltip content={volume === 0 ? 'Unmute audio' : 'Mute audio'}>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
                className="text-[#94A3B8] hover:text-[#F4F7FB] transition-colors"
              >
                {volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#FB7185]" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#34D399]" aria-hidden="true" />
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
            <span className="font-mono-tabular text-[10px] text-[#94A3B8] w-7 text-right">
              {Math.round(volume * 100)}%
            </span>
          </div>

          {source && (
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-[#94A3B8] truncate max-w-[220px] pl-1">
              <Waves className="h-3.5 w-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
              <span className="truncate font-medium text-[#E2E8F0]">{source.title}</span>
            </span>
          )}
        </div>

        {/* Accessible Radix Switch layer toggles */}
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
                    layer.checked ? 'text-[#E2E8F0]' : 'text-[#64748B]'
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
            className="overflow-hidden border-b border-white/[0.07] bg-[#0B1019]"
          >
            <div className="px-4 py-2.5">
              {jobState.status === 'loading-model' && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[#FCD34D] inline-flex items-center gap-1.5 font-medium">
                      <Sparkles className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                      Downloading local Whisper model ({jobState.backend.toUpperCase()})
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
                      {jobState.file} · {jobState.progressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#F59E0B] to-[#FCD34D] transition-all duration-200 rounded-full"
                      style={{ width: `${Math.max(4, jobState.progressPct)}%` }}
                    />
                  </div>
                  {jobState.note && (
                    <p className="text-[11px] text-[#94A3B8]">{jobState.note}</p>
                  )}
                </div>
              )}

              {jobState.status === 'transcribing' && (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#7DD3FC] inline-flex items-center gap-1.5 font-medium">
                    <Sparkles className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                    Web Audio DSP ready · Running on-device Whisper alignment (
                    {jobState.backend.toUpperCase()})...
                  </span>
                  <span className="font-mono-tabular text-[11px] text-[#64748B]">Web Worker</span>
                </div>
              )}

              {jobState.status === 'error' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#FDA4AF] inline-flex items-center gap-1.5">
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

      {/* HiDPI Canvas 2D Oscilloscope */}
      <div ref={containerRef} className="relative w-full select-none">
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

        {/* Floating HUD readout for hovered filler pin OR waveform timestamp + word */}
        {hoveredPin ? (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-lg border border-[#FB7185]/45 bg-[#101520]/95 px-2.5 py-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.68)] backdrop-blur-md"
            style={{
              left: `${Math.max(96, Math.min(canvasWidth - 96, hoveredPin.x))}px`,
              top: `${Math.max(8, hoveredPin.y + 16)}px`,
            }}
          >
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-[#FDA4AF]">
                &ldquo;{hoveredPin.filler.phrase}&rdquo;
              </span>
              <span className="font-mono-tabular text-[11px] text-[#94A3B8]">
                {formatTime(hoveredPin.filler.startSec)}
              </span>
            </div>
            <p className="text-[10px] text-[#94A3B8] mt-0.5">Click pin to play from -0.8s</p>
          </div>
        ) : (
          hoverInspection && (
            <div
              className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-lg border border-white/[0.12] bg-[#0F141F]/92 px-2.5 py-1 shadow-[0_10px_28px_rgba(0,0,0,0.58)] backdrop-blur-md"
              style={{
                left: `${Math.max(76, Math.min(canvasWidth - 76, hoverInspection.x))}px`,
                top: '18px',
              }}
            >
              <div className="flex items-center gap-2 text-[11px] whitespace-nowrap">
                <span className="font-mono-tabular text-[#6EE7B7]">
                  {formatTime(hoverInspection.timeSec)}
                </span>
                {hoverInspection.word && (
                  <>
                    <span className="text-white/20">·</span>
                    <span
                      className={`font-medium ${
                        hoverInspection.word.isFiller ? 'text-[#FDA4AF]' : 'text-[#F4F7FB]'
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

      {/* Bottom signal legend & keyboard-accessible acoustic telemetry (P1-6) */}
      <div className="border-t border-white/[0.07] bg-[#0B0F17] px-3.5 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#94A3B8]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2.5 rounded-full bg-[#34D399]" /> Ideal 110–165 WPM
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2.5 rounded-full bg-[#F59E0B]" /> Fast 165–190
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2.5 rounded-full bg-[#FB7185]" /> Rush / Filler / Stall
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 rounded-full bg-[#38BDF8]" /> Pitch F0 (YIN)
          </span>
        </div>

        {dsp && (
          <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-[11px] text-[#94A3B8]">
            <Tooltip content="Estimated speech-to-noise ratio (90th vs 12th percentile frame RMS). Clips under 14 dB degrade Whisper accuracy.">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-white/[0.05] transition-colors text-[#94A3B8]"
              >
                <span>SNR</span>
                <strong className={dsp.snrDb < 14 ? 'text-[#FCD34D]' : 'text-[#E2E8F0]'}>
                  {dsp.snrDb.toFixed(1)} dB
                </strong>
              </button>
            </Tooltip>
            <Tooltip content="Percentage of samples reaching >= 97% full-scale amplitude (mic clipping distortion).">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-white/[0.05] transition-colors text-[#94A3B8]"
              >
                <span>Clip</span>
                <strong className={dsp.clippingRatio > 0.005 ? 'text-[#FCD34D]' : 'text-[#E2E8F0]'}>
                  {(dsp.clippingRatio * 100).toFixed(2)}%
                </strong>
              </button>
            </Tooltip>
            <Tooltip content="Median voiced fundamental frequency estimated by YIN autocorrelation.">
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-white/[0.05] transition-colors text-[#94A3B8]"
              >
                <span>F0</span>
                <strong className="text-[#7DD3FC]">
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
