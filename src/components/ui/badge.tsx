import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type BadgeTone = 'mint' | 'amber' | 'coral' | 'cyan' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  readonly tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  mint: 'border-[#34D399]/30 bg-[#34D399]/10 text-[#6EE7B7]',
  amber: 'border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FCD34D]',
  coral: 'border-[#FB7185]/30 bg-[#FB7185]/10 text-[#FDA4AF]',
  cyan: 'border-[#38BDF8]/30 bg-[#38BDF8]/10 text-[#7DD3FC]',
  neutral: 'border-white/[0.08] bg-white/[0.04] text-[#94A3B8]',
};

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-none tracking-[-0.01em]',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
