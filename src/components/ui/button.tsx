import type { ComponentPropsWithoutRef, Ref } from 'react';
import { motion, type HTMLMotionProps } from 'motion/react';
import { cn } from '../../lib/cn';
import { snappySpring, tactileTap } from '../../lib/motion';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost' | 'surface';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'icon';

export interface ButtonProps
  extends Omit<
    HTMLMotionProps<'button'>,
    'children'
  > {
  readonly ref?: Ref<HTMLButtonElement>;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly children?: ComponentPropsWithoutRef<'button'>['children'];
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2EE6A6] text-[#081012] border border-[#2EE6A6] font-semibold shadow-[0_1px_12px_rgba(46,230,166,0.22)] hover:bg-[#49efb6] active:bg-[#22d497]',
  secondary:
    'bg-[#181E26] text-[#E2E8F0] border border-[#2E3846] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] hover:border-[#475569] hover:bg-[#1E2631] hover:text-white',
  accent:
    'bg-[#4CC9F0]/14 text-[#74D7F5] border border-[#4CC9F0]/45 hover:bg-[#4CC9F0]/22 hover:border-[#4CC9F0]/70 hover:text-[#B8EDFC]',
  danger:
    'bg-[#FF5A67]/14 text-[#FF7A85] border border-[#FF5A67]/45 hover:bg-[#FF5A67]/24 hover:border-[#FF5A67]/75 hover:text-[#FFA3AA]',
  surface:
    'bg-[#11151C] text-[#CBD5E1] border border-[#232A34] hover:border-[#374355] hover:bg-[#171D26] hover:text-[#F8FAFC]',
  ghost:
    'bg-transparent text-[#94A3B8] border border-transparent hover:bg-[#1B222C] hover:text-[#F1F5F9]',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] rounded-md gap-1.5',
  sm: 'h-8 px-3 text-xs rounded-md gap-1.5',
  md: 'h-9 px-3.5 text-xs sm:text-sm rounded-md gap-2',
  icon: 'h-8 w-8 p-0 rounded-md justify-center',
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
        'inline-flex items-center justify-center font-medium select-none transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-[#2EE6A6] focus-visible:outline-offset-2',
        VARIANT_STYLES[variant],
        SIZE_STYLES[size],
        className,
      )}
      {...props}
    />
  );
}
