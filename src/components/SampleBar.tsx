import { useRef, type ChangeEvent } from 'react';
import { Mic, Square, Upload, AlertTriangle, Radio } from 'lucide-react';
import type { AudioSource, BuiltInSample } from '../types';
import { formatTime } from '../lib/analysis/cadence';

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

const BADGE_CLASSES: Record<BuiltInSample['badgeTone'], string> = {
  amber: 'border-[#F5A623]/40 bg-[#F5A623]/12 text-[#F5A623]',
  coral: 'border-[#FF5A67]/40 bg-[#FF5A67]/12 text-[#FF5A67]',
  mint: 'border-[#2EE6A6]/40 bg-[#2EE6A6]/12 text-[#2EE6A6]',
  cyan: 'border-[#4CC9F0]/40 bg-[#4CC9F0]/12 text-[#4CC9F0]',
};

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
    <section
      aria-label="Audio input deck"
      className="panel-surface rounded-lg p-3 sm:p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-[#2EE6A6]" aria-hidden="true" />
          <h2 className="font-mono-tabular text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
            Input Deck · Instant Speech Samples or Live Capture
          </h2>
        </div>

        {/* Live capture & upload actions */}
        <div className="flex flex-wrap items-center gap-2">
          {isRecording ? (
            <div className="inline-flex items-center gap-2.5 rounded-md border border-[#FF5A67]/60 bg-[#FF5A67]/10 px-3 py-1.5">
              <button
                type="button"
                onClick={onToggleRecording}
                className="inline-flex items-center gap-1.5 rounded bg-[#FF5A67] px-2.5 py-1 text-xs font-semibold text-[#0B0D10] hover:bg-[#ff727d] transition-colors"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                Stop &amp; Analyze
              </button>

              <span className="font-mono-tabular text-xs font-semibold text-[#FF5A67]">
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
                      className={`h-3.5 w-1.5 rounded-[1px] transition-colors ${
                        lit ? ledColor : 'bg-[#232A34]'
                      }`}
                    />
                  );
                })}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={onToggleRecording}
              disabled={isDecoding}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#2EE6A6]/50 bg-[#2EE6A6]/12 px-3 py-1.5 text-xs font-semibold text-[#2EE6A6] hover:bg-[#2EE6A6]/20 disabled:opacity-50 transition-colors"
            >
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              Record Mic
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isDecoding || isRecording}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#323C4A] bg-[#181E26] px-3 py-1.5 text-xs font-medium text-[#E2E8F0] hover:border-[#4CC9F0]/60 hover:text-white disabled:opacity-50 transition-colors"
          >
            <Upload className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
            Upload Audio
          </button>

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
          className="flex items-center gap-2 rounded-md border border-[#FF5A67]/40 bg-[#FF5A67]/10 px-3 py-2 text-xs text-[#FF5A67]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{micError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {samples.map((sample) => {
          const isSelected = activeSampleId === sample.id;
          return (
            <button
              key={sample.id}
              type="button"
              disabled={isRecording}
              onClick={() => onSelectSample(sample)}
              aria-pressed={isSelected}
              className={`group text-left rounded-md border p-3 transition-all disabled:opacity-50 ${
                isSelected
                  ? 'border-[#2EE6A6] bg-[#182226] shadow-[inset_0_0_0_1px_rgba(46,230,166,0.25)]'
                  : 'border-[#232A34] bg-[#0F1318] hover:border-[#394556] hover:bg-[#141A21]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="font-display text-sm font-semibold text-[#F1F5F9] truncate">
                  {sample.title}
                </span>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold tracking-wider ${BADGE_CLASSES[sample.badgeTone]}`}
                >
                  {sample.badge}
                </span>
              </div>
              <p className="text-xs text-[#94A3B8] leading-snug line-clamp-2">{sample.subtitle}</p>
            </button>
          );
        })}
      </div>
    </section>
  );
}
