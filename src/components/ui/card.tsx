import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly variant?: 'panel' | 'elevated' | 'inset' | 'hero';
}

const CARD_VARIANTS: Record<NonNullable<CardProps['variant']>, string> = {
  panel:
    'bg-[#111620]/95 border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_10px_32px_rgba(0,0,0,0.34)]',
  elevated:
    'bg-[#131926]/95 border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_12px_36px_rgba(0,0,0,0.38)]',
  inset:
    'bg-[#0C0F16] border border-white/[0.06] shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]',
  hero:
    'bg-[#10151F]/98 border border-white/[0.10] shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_20px_54px_rgba(0,0,0,0.52)]',
};

export function Card({ variant = 'panel', className, ...props }: CardProps) {
  return <div className={cn('rounded-xl', CARD_VARIANTS[variant], className)} {...props} />;
}
