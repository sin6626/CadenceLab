import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly variant?: 'panel' | 'elevated' | 'inset';
}

const CARD_VARIANTS: Record<NonNullable<CardProps['variant']>, string> = {
  panel:
    'bg-[#12161D]/95 border border-[#232B36] shadow-[inset_0_1px_0_rgba(255,255,255,0.04),0_8px_28px_rgba(0,0,0,0.28)]',
  elevated:
    'bg-[#151B23]/95 border border-[#27303D] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_6px_22px_rgba(0,0,0,0.26)]',
  inset:
    'bg-[#0D1016] border border-[#202731] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]',
};

export function Card({ variant = 'panel', className, ...props }: CardProps) {
  return <div className={cn('rounded-lg', CARD_VARIANTS[variant], className)} {...props} />;
}
