import type { ComponentPropsWithoutRef, Ref } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { cn } from '../../lib/cn';
import { snappySpring, tactileTap } from '../../lib/motion';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost' | 'surface';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'icon';

export interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  readonly ref?: Ref<HTMLButtonElement>;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly children?: ComponentPropsWithoutRef<'button'>['children'];
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-gradient-to-b from-[#34D399] to-[#10B981] text-[#05130E] border border-[#6EE7B7]/40 font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_18px_rgba(52,211,153,0.28)] hover:brightness-105 active:brightness-95',
  secondary:
    'bg-[#161D29] text-[#E8EFFA] border border-white/[0.10] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] hover:border-white/[0.18] hover:bg-[#1C2535] hover:text-white',
  accent:
    'bg-[#38BDF8]/12 text-[#7DD3FC] border border-[#38BDF8]/30 shadow-[inset_0_1px_0_rgba(125,211,252,0.12)] hover:bg-[#38BDF8]/20 hover:border-[#38BDF8]/50 hover:text-[#BAE6FD]',
  danger:
    'bg-[#FB7185]/12 text-[#FDA4AF] border border-[#FB7185]/30 hover:bg-[#FB7185]/20 hover:border-[#FB7185]/50 hover:text-[#FECDD3]',
  surface:
    'bg-white/[0.03] text-[#CBD5E1] border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] hover:border-white/[0.16] hover:bg-white/[0.06] hover:text-[#F4F7FB]',
  ghost:
    'bg-transparent text-[#94A3B8] border border-transparent hover:bg-white/[0.06] hover:text-[#F4F7FB]',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] rounded-lg gap-1.5',
  sm: 'h-8 px-3 text-xs rounded-lg gap-1.5',
  md: 'h-9 px-3.5 text-xs sm:text-sm rounded-lg gap-2',
  icon: 'h-9 w-9 p-0 rounded-lg justify-center',
};

export function Button({
  ref,
  variant = 'secondary',
  size = 'sm',
  type = 'button',
  className,
  disabled,
  whileTap,
  transition,
  ...props
}: ButtonProps) {
  return (
    <motion.button
      ref={ref}
      type={type}
      disabled={disabled}
      whileTap={disabled ? undefined : (whileTap ?? tactileTap)}
      transition={transition ?? snappySpring}
      className={cn(
        'inline-flex items-center justify-center font-medium select-none transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-[#34D399] focus-visible:outline-offset-2',
        VARIANT_STYLES[variant],
        SIZE_STYLES[size],
        className,
      )}
      {...props}
    />
  );
}
