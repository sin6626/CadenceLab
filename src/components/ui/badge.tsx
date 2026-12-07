import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export type BadgeTone = 'mint' | 'amber' | 'coral' | 'cyan' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  readonly tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  mint: 'border-[#2EE6A6]/40 bg-[#2EE6A6]/12 text-[#2EE6A6]',
  amber: 'border-[#F5A623]/40 bg-[#F5A623]/12 text-[#F5A623]',
  coral: 'border-[#FF5A67]/40 bg-[#FF5A67]/12 text-[#FF6B77]',
  cyan: 'border-[#4CC9F0]/40 bg-[#4CC9F0]/12 text-[#5FD0F3]',
  neutral: 'border-[#2A3340] bg-[#161C24] text-[#94A3B8]',
};

export function Badge({ tone = 'neutral', className, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider leading-none',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
