import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  readonly variant?: 'panel' | 'elevated' | 'inset' | 'hero';
}

const CARD_VARIANTS: Record<NonNullable<CardProps['variant']>, string> = {
  panel:
    'rounded-2xl bg-white border border-[#E5E2D9] shadow-[0_1px_2px_rgba(20,21,24,0.04),0_12px_30px_-14px_rgba(20,21,24,0.08)]',
  elevated:
    'rounded-2xl bg-white border border-[#E5E2D9] shadow-[0_1px_2px_rgba(20,21,24,0.04),0_14px_34px_-16px_rgba(20,21,24,0.09)]',
  inset:
    'rounded-xl bg-[#FAF9F5] border border-[#E8E5DC] shadow-[inset_0_1px_2px_rgba(20,21,24,0.035)]',
  hero:
    'rounded-2xl bg-white border border-[#E2DFD5] shadow-[0_1px_3px_rgba(20,21,24,0.05),0_18px_42px_-18px_rgba(20,21,24,0.11)]',
};

export function Card({ variant = 'panel', className, ...props }: CardProps) {
  return <div className={cn(CARD_VARIANTS[variant], className)} {...props} />;
}
