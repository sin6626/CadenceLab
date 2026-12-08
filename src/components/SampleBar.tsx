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
  coral: 'bg-[#FB7185] shadow-[0_0_8px_rgba(251,113,133,0.65)]',
  amber: 'bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.65)]',
  mint: 'bg-[#34D399] shadow-[0_0_8px_rgba(52,211,153,0.65)]',
  cyan: 'bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.65)]',
};

const LABEL_TONES: Record<BuiltInSample['badgeTone'], string> = {
  coral: 'text-[#FDA4AF]',
  amber: 'text-[#FCD34D]',
  mint: 'text-[#6EE7B7]',
  cyan: 'text-[#7DD3FC]',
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
    <section aria-label="Built-in speech samples" className="space-y-2.5">
      {micError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-[#FB7185]/35 bg-[#FB7185]/10 px-3.5 py-2.5 text-xs text-[#FDA4AF]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{micError}</span>
        </div>
      )}

      {/* Streamlined segmented speech sample selector strip (no heavy outer box wrapper) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-1.5 rounded-2xl border border-white/[0.07] bg-[#0C0F16]/90 p-1.5 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]">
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
              className={`relative group text-left rounded-xl px-3.5 py-2.5 transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#34D399] focus-visible:outline-offset-2 ${
                isSelected ? 'text-[#F4F7FB]' : 'text-[#94A3B8] hover:bg-white/[0.03]'
              }`}
            >
              {isSelected && (
                <motion.span
                  layoutId="active-sample-plate"
                  transition={snappySpring}
                  className="pointer-events-none absolute inset-0 rounded-xl border border-white/[0.12] bg-[#141B27] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_6px_20px_rgba(0,0,0,0.38)] overflow-hidden"
                  aria-hidden="true"
                >
                  <span className="absolute inset-x-4 top-0 h-[2px] rounded-full bg-gradient-to-r from-[#34D399] via-[#22D3EE] to-[#38BDF8] opacity-90" />
                </motion.span>
              )}

              <div className="relative z-10 flex items-center justify-between gap-2 mb-1">
                <span
                  className={`font-display text-[13px] sm:text-sm font-semibold truncate transition-colors ${
                    isSelected ? 'text-[#F4F7FB]' : 'text-[#CBD5E1] group-hover:text-[#F4F7FB]'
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
              <p className="relative z-10 text-xs text-[#64748B] group-hover:text-[#94A3B8] leading-snug line-clamp-1 transition-colors">
                {sample.subtitle}
              </p>
            </motion.button>
          );
        })}
      </div>
    </section>
  );
}
