import type { ComponentPropsWithoutRef, Ref } from 'react';
import { Switch as RadixSwitch } from 'radix-ui';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { snappySpring } from '../../lib/motion';

export type SwitchTone = 'mint' | 'cyan' | 'coral' | 'amber';

export interface SwitchProps extends ComponentPropsWithoutRef<typeof RadixSwitch.Root> {
  readonly ref?: Ref<HTMLButtonElement>;
  readonly tone?: SwitchTone;
}

const ACTIVE_TRACK: Record<SwitchTone, string> = {
  mint: 'data-[state=checked]:bg-[#0F9D78] data-[state=checked]:border-[#0C8666]',
  cyan: 'data-[state=checked]:bg-[#2563EB] data-[state=checked]:border-[#1D4ED8]',
  coral: 'data-[state=checked]:bg-[#E5481F] data-[state=checked]:border-[#C73814]',
  amber: 'data-[state=checked]:bg-[#D97706] data-[state=checked]:border-[#B45309]',
};

export function Switch({
  ref,
  checked,
  tone = 'mint',
  className,
  ...props
}: SwitchProps) {
  return (
    <RadixSwitch.Root
      ref={ref}
      checked={checked}
      className={cn(
        'peer inline-flex h-[19px] w-[34px] shrink-0 cursor-pointer items-center rounded-full border border-[#D4D0C5] bg-[#E4E1D8] p-[2px] shadow-[inset_0_1px_2px_rgba(20,21,24,0.08)] transition-colors focus-visible:outline-2 focus-visible:outline-[#0F9D78] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45',
        checked ? 'justify-end' : 'justify-start',
        ACTIVE_TRACK[tone],
        className,
      )}
      {...props}
    >
      <RadixSwitch.Thumb asChild>
        <motion.span
          layout
          transition={snappySpring}
          className={cn(
            'pointer-events-none block h-[13px] w-[13px] rounded-full bg-white shadow-[0_1px_3px_rgba(20,21,24,0.28)] transition-colors',
            checked ? 'bg-white' : 'bg-[#FAF9F5]',
          )}
        />
      </RadixSwitch.Thumb>
    </RadixSwitch.Root>
  );
}
