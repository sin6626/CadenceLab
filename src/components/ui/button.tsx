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
    'bg-[#141518] text-white border border-[#141518] font-semibold shadow-[0_1px_2px_rgba(20,21,24,0.18),0_8px_20px_-8px_rgba(20,21,24,0.42)] hover:bg-[#24262C] active:bg-[#0D0E10]',
  secondary:
    'bg-white text-[#141518] border border-[#DDDAD0] shadow-[0_1px_2px_rgba(20,21,24,0.04)] hover:border-[#C9C5B8] hover:bg-[#FAF9F5]',
  accent:
    'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] shadow-[0_1px_2px_rgba(37,99,235,0.06)] hover:bg-[#DBEAFE] hover:border-[#93C5FD] hover:text-[#1E40AF]',
  danger:
    'bg-[#FFF1EC] text-[#B92B0C] border border-[#F5C2B2] hover:bg-[#FFE3D9] hover:border-[#EA9B82] hover:text-[#9A2108]',
  surface:
    'bg-[#F5F4EF] text-[#3E434D] border border-[#E3E0D6] hover:border-[#CFCBC0] hover:bg-[#ECEAE3] hover:text-[#141518]',
  ghost:
    'bg-transparent text-[#4B505B] border border-transparent hover:bg-[#ECEAE3]/80 hover:text-[#141518]',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-xs rounded-lg gap-1.5',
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
        'inline-flex items-center justify-center font-medium select-none transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none focus-visible:outline-2 focus-visible:outline-[#0F9D78] focus-visible:outline-offset-2',
        VARIANT_STYLES[variant],
        SIZE_STYLES[size],
        className,
      )}
      {...props}
    />
  );
}
