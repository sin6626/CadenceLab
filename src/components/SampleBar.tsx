import { motion } from 'motion/react';
import { AlertTriangle } from 'lucide-react';
import type { AudioSource, BuiltInSample } from '../types';
import { snappySpring, tactileTap } from '../lib/motion';

interface SampleBarProps {
  readonly samples: readonly BuiltInSample[];
  readonly currentSource: AudioSource | null;
  readonly isRecording: boolean;
  readonly micError: string | null;
  readonly onSelectSample: (sample: BuiltInSample) => void;
}

const DOT_STYLES: Record<BuiltInSample['badgeTone'], string> = {
  coral: 'bg-[#E5481F]',
  amber: 'bg-[#D97706]',
  mint: 'bg-[#0F9D78]',
  cyan: 'bg-[#2563EB]',
};

const LABEL_TONES: Record<BuiltInSample['badgeTone'], string> = {
  coral: 'text-[#B92B0C]',
  amber: 'text-[#A14B08]',
  mint: 'text-[#06694E]',
  cyan: 'text-[#1D4ED8]',
};

const TOP_BAR_TONES: Record<BuiltInSample['badgeTone'], string> = {
  coral: 'bg-[#E5481F]',
  amber: 'bg-[#D97706]',
  mint: 'bg-[#0F9D78]',
  cyan: 'bg-[#2563EB]',
};

export function SampleBar({
  samples,
  currentSource,
  isRecording,
  micError,
  onSelectSample,
}: SampleBarProps) {
  const activeSampleId = currentSource?.kind === 'sample' ? currentSource.sampleId : null;

  return (
    <section aria-label="Editorial introduction and speech samples" className="space-y-3">
      {/* Compact editorial invitation strip: Instrument Serif headline + calm local-first subtitle */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-1 px-0.5 pt-0.5">
        <h1 className="font-editorial text-[28px] sm:text-[34px] leading-[1.06] tracking-[-0.015em] text-[#141518]">
          Hear where your pitch rushes, stalls, or slips.
        </h1>
        <p className="text-xs sm:text-[13px] text-[#4B505B] leading-snug md:pb-1">
          100% browser-local Whisper and acoustic diagnostics. Zero uploads, zero API keys.
        </p>
      </div>

      {micError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#F5C2B2] bg-[#FFF1EC] px-3.5 py-2.5 text-xs text-[#B92B0C]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{micError}</span>
        </div>
      )}

      {/* Recessed warm-stone 4-sample selector tray with sliding elevated white active card */}
      <div
        role="group"
        aria-label="Built-in speech samples"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 rounded-2xl border border-[#E2DFD6] bg-[#ECEAE3] p-1.5 shadow-[inset_0_1px_2px_rgba(20,21,24,0.06)]"
      >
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
              className={`relative group text-left rounded-xl px-3.5 py-2.5 transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#0F9D78] focus-visible:outline-offset-2 ${
                isSelected ? 'text-[#141518]' : 'text-[#4B505B] hover:bg-white/55'
              }`}
            >
              {isSelected && (
                <motion.span
                  layoutId="active-sample-plate"
                  transition={snappySpring}
                  className="pointer-events-none absolute inset-0 rounded-xl border border-[#E2DFD6] bg-white shadow-[0_1px_2px_rgba(20,21,24,0.06),0_8px_20px_-8px_rgba(20,21,24,0.14)] overflow-hidden"
                  aria-hidden="true"
                >
                  <span
                    className={`absolute inset-x-4 top-0 h-[2px] rounded-full opacity-85 ${TOP_BAR_TONES[sample.badgeTone]}`}
                  />
                </motion.span>
              )}

              <div className="relative z-10 flex items-center justify-between gap-2 mb-0.5">
                <span
                  className={`font-display text-[13px] sm:text-sm font-semibold truncate transition-colors ${
                    isSelected ? 'text-[#141518]' : 'text-[#2B2E36] group-hover:text-[#141518]'
                  }`}
                >
                  {sample.title}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium shrink-0 ${LABEL_TONES[sample.badgeTone]}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${DOT_STYLES[sample.badgeTone]}`}
                    aria-hidden="true"
                  />
                  {sample.badge}
                </span>
              </div>
              <p className="relative z-10 text-xs text-[#636976] group-hover:text-[#4B505B] leading-snug line-clamp-1 transition-colors">
                {sample.subtitle}
              </p>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
