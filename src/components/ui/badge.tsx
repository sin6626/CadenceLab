import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type BadgeTone = 'mint' | 'amber' | 'coral' | 'cyan' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  readonly tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  mint: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#06694E]',
  amber: 'border-[#FDE68A] bg-[#FFFBEB] text-[#A14B08]',
  coral: 'border-[#F8C9B9] bg-[#FFF1EC] text-[#B92B0C]',
  cyan: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
  neutral: 'border-[#E2DFD6] bg-[#F2F0EA] text-[#4B505B]',
};

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium leading-none tracking-[-0.01em]',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
