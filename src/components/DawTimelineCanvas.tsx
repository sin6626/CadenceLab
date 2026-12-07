import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { Button, Card, Slider, Switch, Tooltip, type SwitchTone } from './ui';
import { snappySpring } from '../lib/motion';

interface DawTimelineCanvasProps {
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
  ideal: '#2EE6A6',
  fast: '#F5A623',
  rush: '#FF5A67',
};

const RATES = [0.75, 1, 1.25] as const;

export function DawTimelineCanvas({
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
  const pinHitboxesRef = useRef<PinHitbox[]>([]);
  const lastNonZeroVolRef = useRef(1);

  const [canvasWidth, setCanvasWidth] = useState(960);
  const [showPitch, setShowPitch] = useState(true);
  const [showPace, setShowPace] = useState(true);
  const [showFillers, setShowFillers] = useState(true);
  const [showPauses, setShowPauses] = useState(true);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [hoveredPin, setHoveredPin] = useState<{
    readonly filler: FillerEvent;
    readonly x: number;
    readonly y: number;
  } | null>(null);

  const canvasHeight = 256;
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

  // Precision 60fps-capable HiDPI Canvas 2D renderer (native RAF playhead updates)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvasWidth * dpr);
    canvas.height = Math.round(canvasHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const paceTop = 0;
    const paceHeight = showPace ? 14 : 0;
    const pinLaneTop = paceHeight + 4;
    const pinLaneHeight = 26;
    const waveTop = pinLaneTop + pinLaneHeight;
    const rulerHeight = 24;
    const waveBottom = canvasHeight - rulerHeight;
    const waveHeight = Math.max(84, waveBottom - waveTop);
    const waveMidY = waveTop + waveHeight * 0.5;

    // Deep studio oscilloscope bed
    ctx.fillStyle = '#090C11';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Subtle baseline guides
    ctx.strokeStyle = 'rgba(35, 43, 54, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, waveMidY);
    ctx.lineTo(canvasWidth, waveMidY);
    ctx.moveTo(0, waveBottom);
    ctx.lineTo(canvasWidth, waveBottom);
    ctx.stroke();

    if (!dsp || durationSec <= 0) {
      ctx.fillStyle = '#64748B';
      ctx.font = '12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        'Select a built-in speech sample, record from your mic, or upload audio.',
        canvasWidth / 2,
        waveMidY - 6,
      );
      pinHitboxesRef.current = [];
      return;
    }

    const timeToX = (t: number) => (t / durationSec) * canvasWidth;

    // 1. Vertical time grid ticks
    const tickInterval = durationSec <= 12 ? 2 : durationSec <= 30 ? 3 : 5;
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    for (let t = 0; t <= durationSec; t += tickInterval) {
      const x = Math.round(timeToX(t)) + 0.5;
      ctx.strokeStyle = 'rgba(35, 43, 54, 0.45)';
      ctx.beginPath();
      ctx.moveTo(x, waveTop);
      ctx.lineTo(x, waveBottom);
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.fillText(formatTime(t), Math.min(canvasWidth - 36, x + 3), canvasHeight - 8);
    }

    // 2. Rolling 3-second pace heatmap strip
    if (showPace) {
      ctx.fillStyle = '#0F141B';
      ctx.fillRect(0, paceTop, canvasWidth, paceHeight);

      if (cadence && cadence.paceBuckets.length > 0) {
        for (const bucket of cadence.paceBuckets) {
          const x1 = timeToX(bucket.startSec);
          const x2 = timeToX(bucket.endSec);
          ctx.fillStyle = PACE_COLORS[bucket.zone];
          ctx.globalAlpha = bucket.zone === 'slow' ? 0.52 : 0.88;
          ctx.fillRect(x1, paceTop + 2, Math.max(1, x2 - x1 - 0.5), paceHeight - 4);
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = '#1B222C';
        ctx.fillRect(0, paceTop + 3, canvasWidth, paceHeight - 6);
      }
    }

    // 3. Pause & dead-air stall highlight bands
    if (showPauses) {
      for (const pause of dsp.pauses) {
        const x1 = timeToX(pause.startSec);
        const x2 = timeToX(pause.endSec);
        const w = Math.max(2, x2 - x1);
        const isStall = pause.kind === 'stall';

        ctx.fillStyle = isStall ? 'rgba(255, 90, 103, 0.14)' : 'rgba(46, 230, 166, 0.08)';
        ctx.fillRect(x1, waveTop, w, waveHeight);

        ctx.strokeStyle = isStall ? 'rgba(255, 90, 103, 0.65)' : 'rgba(46, 230, 166, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x1 + 0.5, waveTop + 0.5, Math.max(1, w - 1), waveHeight - 1);

        if (w >= 26) {
          ctx.fillStyle = isStall ? '#FF6B77' : '#2EE6A6';
          ctx.font = '600 9px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            isStall ? `STALL ${pause.durationSec.toFixed(1)}s` : `${pause.durationSec.toFixed(1)}s`,
            x1 + w / 2,
            waveBottom - 6,
          );
        }
      }
    }

    // 4. Precision bipolar waveform amplitude bars
    const peaks = dsp.peaks;
    const binCount = peaks.length;
    const slotW = canvasWidth / binCount;
    const barW = Math.max(1.2, Math.min(3.5, slotW * 0.66));
    const maxAmpH = waveHeight * 0.43;
    const playheadX = timeToX(currentTimeSec);

    for (let i = 0; i < binCount; i++) {
      const peak = peaks[i] ?? 0;
      const x = i * slotW + (slotW - barW) * 0.5;
      const h = Math.max(2, peak * maxAmpH);
      const played = x <= playheadX;

      ctx.fillStyle = played ? 'rgba(226, 232, 240, 0.92)' : 'rgba(148, 163, 184, 0.36)';
      ctx.fillRect(x, waveMidY - h, barW, h * 2);
    }

    // 5. Pitch (F0) contour curve overlay
    if (showPitch && dsp.pitchTrack.length > 0) {
      const { minHz, maxHz } = pitchBounds;
      const hzSpan = Math.max(40, maxHz - minHz);
      const pitchPadTop = waveTop + 14;
      const pitchPadBottom = waveBottom - 18;
      const pitchH = pitchPadBottom - pitchPadTop;

      ctx.strokeStyle = '#4CC9F0';
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      let drawing = false;
      let prevTime = -10;
      ctx.beginPath();

      for (const pt of dsp.pitchTrack) {
        if (pt.hz === null || pt.timeSec - prevTime > 0.28) {
          if (drawing) {
            ctx.stroke();
            ctx.beginPath();
            drawing = false;
          }
          if (pt.hz === null) continue;
        }

        const x = timeToX(pt.timeSec);
        const norm = Math.max(0, Math.min(1, (pt.hz - minHz) / hzSpan));
        const y = pitchPadBottom - norm * pitchH;

        if (!drawing) {
          ctx.moveTo(x, y);
          drawing = true;
        } else {
          ctx.lineTo(x, y);
        }
        prevTime = pt.timeSec;
      }
      if (drawing) {
        ctx.stroke();
      }

      // Hz scale readout on right edge
      ctx.fillStyle = 'rgba(76, 201, 240, 0.88)';
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${maxHz}Hz`, canvasWidth - 6, pitchPadTop + 8);
      ctx.fillText(`${minHz}Hz`, canvasWidth - 6, pitchPadBottom);
    }

    // 6. Clickable Filler Word Pins
    const hitboxes: PinHitbox[] = [];
    if (showFillers && cadence && cadence.fillers.length > 0) {
      let lastPinX = -100;
      let stagger = false;

      for (const filler of cadence.fillers) {
        const x = Math.max(8, Math.min(canvasWidth - 8, timeToX(filler.startSec)));
        if (x - lastPinX < 18) {
          stagger = !stagger;
        } else {
          stagger = false;
        }
        lastPinX = x;

        const pinY = pinLaneTop + (stagger ? 17 : 9);
        const isHovered = hoveredPin?.filler.id === filler.id;

        ctx.strokeStyle = isHovered ? 'rgba(255, 90, 103, 0.95)' : 'rgba(255, 90, 103, 0.45)';
        ctx.lineWidth = isHovered ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x, pinY + 5);
        ctx.lineTo(x, waveBottom);
        ctx.stroke();

        ctx.fillStyle = '#FF5A67';
        ctx.beginPath();
        ctx.arc(x, pinY, isHovered ? 6 : 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#090C11';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        hitboxes.push({ filler, x, y: pinY });
      }
    }
    pinHitboxesRef.current = hitboxes;

    // 7. Hover hairline
    if (hoverX !== null && hoverX >= 0 && hoverX <= canvasWidth) {
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hoverX, waveTop);
      ctx.lineTo(hoverX, waveBottom);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 8. Scrubber Playhead
    const clampedPlayX = Math.max(1, Math.min(canvasWidth - 1, playheadX));
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(clampedPlayX, paceHeight);
    ctx.lineTo(clampedPlayX, waveBottom);
    ctx.stroke();

    ctx.fillStyle = '#2EE6A6';
    ctx.beginPath();
    ctx.moveTo(clampedPlayX - 5, paceHeight);
    ctx.lineTo(clampedPlayX + 5, paceHeight);
    ctx.lineTo(clampedPlayX, paceHeight + 7);
    ctx.closePath();
    ctx.fill();
  }, [
    canvasWidth,
    canvasHeight,
    dsp,
    cadence,
    durationSec,
    currentTimeSec,
    showPitch,
    showPace,
    showFillers,
    showPauses,
    hoverX,
    hoveredPin,
    pitchBounds,
  ]);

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
    <Card aria-label="Diagnostic audio timeline" className="overflow-hidden">
      {/* Transport, Speed, Gain Slider & Radix Switch Layer Toggles */}
      <div className="border-b border-[#232B36] bg-[#0F131A] px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <Tooltip content={isPlaying ? 'Pause playback (Space)' : 'Play audio (Space)'}>
            <Button
              variant="primary"
              size="icon"
              onClick={onTogglePlay}
              disabled={!dsp}
              aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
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
              variant="secondary"
              size="icon"
              onClick={() => onSeek(0, false)}
              disabled={!dsp}
              aria-label="Rewind to start"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#CBD5E1]" aria-hidden="true" />
            </Button>
          </Tooltip>

          {/* Timecode readout */}
          <div className="font-mono-tabular text-xs sm:text-sm text-[#F8FAFC] bg-[#090C11] border border-[#232B36] rounded-md px-2.5 py-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]">
            <span>{formatTime(currentTimeSec)}</span>
            <span className="text-[#475569] mx-1">/</span>
            <span className="text-[#94A3B8]">{formatTime(durationSec)}</span>
          </div>

          {/* Spring-animated playback speed segmented control */}
          <div
            className="inline-flex items-center rounded-md border border-[#232B36] bg-[#090C11] p-0.5"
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
                  className={`relative px-2 py-1 font-mono-tabular text-[11px] rounded transition-colors ${
                    active ? 'text-[#F8FAFC] font-semibold' : 'text-[#64748B] hover:text-[#CBD5E1]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="playback-rate-pill"
                      transition={snappySpring}
                      className="absolute inset-0 rounded bg-[#1E2631] border border-[#334155]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{rate}x</span>
                </button>
              );
            })}
          </div>

          {/* Radix Slider audio output gain control */}
          <div className="hidden sm:inline-flex items-center gap-2 rounded-md border border-[#232B36] bg-[#090C11] px-2.5 py-1">
            <Tooltip content={volume === 0 ? 'Unmute audio' : 'Mute audio'}>
              <button
                type="button"
                onClick={toggleMute}
                aria-label={volume === 0 ? 'Unmute audio' : 'Mute audio'}
                className="text-[#94A3B8] hover:text-[#F8FAFC] transition-colors"
              >
                {volume === 0 ? (
                  <VolumeX className="h-3.5 w-3.5 text-[#FF5A67]" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 text-[#2EE6A6]" aria-hidden="true" />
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
            <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-[#94A3B8] truncate max-w-[210px] pl-1">
              <Waves className="h-3.5 w-3.5 text-[#4CC9F0] shrink-0" aria-hidden="true" />
              <span className="truncate font-medium text-[#E2E8F0]">{source.title}</span>
            </span>
          )}
        </div>

        {/* Accessible Radix Switch layer controls */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
                  className={`cursor-pointer select-none font-mono-tabular text-[11px] transition-colors ${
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
            className="overflow-hidden border-b border-[#232B36] bg-[#0E131B]"
          >
            <div className="px-3 sm:px-4 py-2">
              {jobState.status === 'loading-model' && (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
                    <span className="text-[#F5A623] inline-flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                      Stage 2 · Downloading Xenova/whisper-tiny.en ({jobState.backend.toUpperCase()})
                    </span>
                    <span className="text-[#94A3B8]">
                      {jobState.file} · {jobState.progressPct}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-[#1C232E] overflow-hidden">
                    <div
                      className="h-full bg-[#F5A623] transition-all duration-200"
                      style={{ width: `${Math.max(4, jobState.progressPct)}%` }}
                    />
                  </div>
                  {jobState.note && (
                    <p className="text-[11px] text-[#94A3B8] font-mono-tabular">{jobState.note}</p>
                  )}
                </div>
              )}

              {jobState.status === 'transcribing' && (
                <div className="flex items-center justify-between gap-2 text-xs font-mono-tabular">
                  <span className="text-[#4CC9F0] inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
                    Stage 1 DSP Ready · Running local Whisper word-timestamp alignment on{' '}
                    {jobState.backend.toUpperCase()}...
                  </span>
                  <span className="text-[#64748B]">Browser Web Worker</span>
                </div>
              )}

              {jobState.status === 'error' && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[#FF7A85] inline-flex items-center gap-1.5">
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

      {/* HiDPI Canvas 2D Container */}
      <div ref={containerRef} className="relative w-full select-none">
        <canvas
          ref={canvasRef}
          style={{ width: `${canvasWidth}px`, height: `${canvasHeight}px` }}
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          className={`block touch-none ${hoveredPin ? 'cursor-pointer' : 'cursor-crosshair'}`}
          aria-label="Interactive speech waveform, rolling pace heatmap, pitch contour, and filler word pins"
        />

        {/* Floating hover readout for filler pin */}
        {hoveredPin && (
          <div
            className="pointer-events-none absolute z-20 -translate-x-1/2 rounded-md border border-[#FF5A67]/60 bg-[#12171F]/96 px-2.5 py-1.5 shadow-[0_12px_30px_rgba(0,0,0,0.65)]"
            style={{
              left: `${Math.max(88, Math.min(canvasWidth - 88, hoveredPin.x))}px`,
              top: `${Math.max(4, hoveredPin.y + 14)}px`,
            }}
          >
            <div className="flex items-center gap-2 font-mono-tabular text-xs">
              <span className="font-semibold text-[#FF7A85]">
                &ldquo;{hoveredPin.filler.phrase}&rdquo;
              </span>
              <span className="text-[#94A3B8]">{formatTime(hoveredPin.filler.startSec)}</span>
            </div>
            <p className="text-[10px] text-[#94A3B8] mt-0.5">Click pin to play from -0.8s</p>
          </div>
        )}
      </div>

      {/* Bottom signal legend & acoustic health telemetry */}
      <div className="border-t border-[#232B36] bg-[#0C1016] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-[#94A3B8]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-[1px] bg-[#2EE6A6]" /> Ideal 110-165 WPM
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-[1px] bg-[#F5A623]" /> Fast 165-190
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-3 rounded-[1px] bg-[#FF5A67]" /> Rush &gt;190 / Filler / Stall
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-3 bg-[#4CC9F0]" /> Pitch F0 (YIN)
          </span>
        </div>

        {dsp && (
          <div className="flex flex-wrap items-center gap-3 text-[#94A3B8]">
            <Tooltip content="Estimated speech-to-noise ratio (90th vs 12th percentile frame RMS). Clips under 14 dB degrade Whisper accuracy.">
              <span className="cursor-help">
                SNR:{' '}
                <strong className={dsp.snrDb < 14 ? 'text-[#F5A623]' : 'text-[#E2E8F0]'}>
                  {dsp.snrDb.toFixed(1)} dB
                </strong>
              </span>
            </Tooltip>
            <Tooltip content="Percentage of samples reaching >= 97% full-scale amplitude (mic clipping distortion).">
              <span className="cursor-help">
                CLIP:{' '}
                <strong className={dsp.clippingRatio > 0.005 ? 'text-[#F5A623]' : 'text-[#E2E8F0]'}>
                  {(dsp.clippingRatio * 100).toFixed(2)}%
                </strong>
              </span>
            </Tooltip>
            <Tooltip content="Median voiced fundamental frequency estimated by YIN autocorrelation.">
              <span className="cursor-help">
                F0:{' '}
                <strong className="text-[#4CC9F0]">
                  {dsp.pitchStats.medianHz ? `${Math.round(dsp.pitchStats.medianHz)} Hz` : 'n/a'}
                </strong>
              </span>
            </Tooltip>
          </div>
        )}
      </div>
    </Card>
  );
}
