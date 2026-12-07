import { useRef, type ChangeEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Mic, Square, Upload, AlertTriangle, Radio } from 'lucide-react';
import type { AudioSource, BuiltInSample } from '../types';
import { formatTime } from '../lib/analysis/cadence';
import { Badge, Button, Card, Tooltip } from './ui';
import { snappySpring, tactileTap } from '../lib/motion';

interface SampleBarProps {
  readonly samples: readonly BuiltInSample[];
  readonly currentSource: AudioSource | null;
  readonly isDecoding: boolean;
  readonly isRecording: boolean;
  readonly recordingElapsedSec: number;
  readonly vuLevel: number;
  readonly micError: string | null;
  readonly onSelectSample: (sample: BuiltInSample) => void;
  readonly onToggleRecording: () => void;
  readonly onUploadFile: (file: File) => void;
}

const LED_COUNT = 10;

export function SampleBar({
  samples,
  currentSource,
  isDecoding,
  isRecording,
  recordingElapsedSec,
  vuLevel,
  micError,
  onSelectSample,
  onToggleRecording,
  onUploadFile,
}: SampleBarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    event.target.value = '';
  };

  const activeSampleId = currentSource?.kind === 'sample' ? currentSource.sampleId : null;

  return (
    <section aria-label="Audio input deck">
      <Card className="p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-[#2EE6A6]" aria-hidden="true" />
          <h2 className="font-mono-tabular text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
            Input Deck · Instant Speech Samples or Live Capture
          </h2>
        </div>

        {/* Live capture & upload actions */}
        <div className="flex flex-wrap items-center gap-2">
          <AnimatePresence mode="wait" initial={false}>
            {isRecording ? (
              <motion.div
                key="recording-hud"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={snappySpring}
                className="inline-flex items-center gap-2.5 rounded-md border border-[#FF5A67]/60 bg-[#FF5A67]/12 px-2.5 py-1"
              >
                <Button
                  variant="danger"
                  size="xs"
                  onClick={onToggleRecording}
                  className="bg-[#FF5A67] text-[#0B0D10] border-[#FF5A67] font-semibold hover:bg-[#ff727d] hover:text-[#0B0D10]"
                >
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  Stop &amp; Analyze
                </Button>

                <span className="font-mono-tabular text-xs font-semibold text-[#FF7A85]">
                  {formatTime(recordingElapsedSec)}
                </span>

                {/* 10-segment hardware VU bar */}
                <div className="flex items-center gap-0.5" aria-label="Microphone level meter">
                  {Array.from({ length: LED_COUNT }, (_, idx) => {
                    const threshold = (idx + 1) / LED_COUNT;
                    const lit = vuLevel >= threshold * 0.85;
                    const ledColor =
                      idx >= 8 ? 'bg-[#FF5A67]' : idx >= 6 ? 'bg-[#F5A623]' : 'bg-[#2EE6A6]';
                    return (
                      <span
                        key={idx}
                        className={`h-3.5 w-1.5 rounded-[1px] transition-colors duration-75 ${
                          lit ? ledColor : 'bg-[#232B36]'
                        }`}
                      />
                    );
                  })}
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="record-idle"
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={snappySpring}
              >
                <Tooltip content="Record directly from your microphone. Runs 100% locally in Web Audio + Whisper.">
                  <Button
                    variant="surface"
                    size="sm"
                    onClick={onToggleRecording}
                    disabled={isDecoding}
                    className="border-[#2EE6A6]/45 bg-[#2EE6A6]/10 text-[#2EE6A6] hover:bg-[#2EE6A6]/18 hover:border-[#2EE6A6]/75 hover:text-[#5BF2BE]"
                  >
                    <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                    Record Mic
                  </Button>
                </Tooltip>
              </motion.div>
            )}
          </AnimatePresence>

          <Tooltip content="Load any local .wav, .mp3, .m4a, .webm, or .ogg recording without uploading it.">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isDecoding || isRecording}
            >
              <Upload className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
              Upload Audio
            </Button>
          </Tooltip>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg"
            onChange={handleFileChange}
            className="hidden"
            aria-label="Upload audio file"
          />
        </div>
      </div>

      {micError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-md border border-[#FF5A67]/40 bg-[#FF5A67]/10 px-3 py-2 text-xs text-[#FF7A85]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{micError}</span>
        </div>
      )}

      {/* 4 Built-in real speech sample selectors with shared layoutId hardware ring */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {samples.map((sample) => {
          const isSelected = activeSampleId === sample.id;
          return (
            <motion.button
              key={sample.id}
              type="button"
              disabled={isRecording}
              whileTap={isRecording ? undefined : tactileTap}
              transition={snappySpring}
              onClick={() => onSelectSample(sample)}
              aria-pressed={isSelected}
              className={`relative group text-left rounded-lg border p-3 transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#2EE6A6] focus-visible:outline-offset-2 ${
                isSelected
                  ? 'border-transparent bg-[#142024]'
                  : 'border-[#222A35] bg-[#0D1117] hover:border-[#364355] hover:bg-[#131922]'
              }`}
            >
              {isSelected && (
                <motion.span
                  layoutId="active-sample-ring"
                  transition={snappySpring}
                  className="pointer-events-none absolute inset-0 rounded-lg border border-[#2EE6A6]/80 shadow-[inset_0_1px_0_rgba(46,230,166,0.28),0_0_0_1px_rgba(46,230,166,0.16)]"
                  aria-hidden="true"
                />
              )}

              <div className="relative z-10 flex items-center justify-between gap-2 mb-1.5">
                <span className="font-display text-sm font-semibold text-[#F8FAFC] truncate">
                  {sample.title}
                </span>
                <Badge tone={sample.badgeTone} className="shrink-0">
                  {sample.badge}
                </Badge>
              </div>
              <p className="relative z-10 text-xs text-[#94A3B8] leading-snug line-clamp-2">
                {sample.subtitle}
              </p>
            </motion.button>
          );
        })}
      </div>
      </Card>
    </section>
  );
}
