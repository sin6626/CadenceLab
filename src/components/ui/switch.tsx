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
  mint: 'data-[state=checked]:bg-[#34D399]/22 data-[state=checked]:border-[#34D399]/55',
  cyan: 'data-[state=checked]:bg-[#38BDF8]/22 data-[state=checked]:border-[#38BDF8]/55',
  coral: 'data-[state=checked]:bg-[#FB7185]/22 data-[state=checked]:border-[#FB7185]/55',
  amber: 'data-[state=checked]:bg-[#F59E0B]/22 data-[state=checked]:border-[#F59E0B]/55',
};

const ACTIVE_THUMB: Record<SwitchTone, string> = {
  mint: 'bg-[#34D399] shadow-[0_0_8px_rgba(52,211,153,0.55)]',
  cyan: 'bg-[#38BDF8] shadow-[0_0_8px_rgba(56,189,248,0.55)]',
  coral: 'bg-[#FB7185] shadow-[0_0_8px_rgba(251,113,133,0.55)]',
  amber: 'bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.55)]',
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
        'peer inline-flex h-[18px] w-[32px] shrink-0 cursor-pointer items-center rounded-full border border-white/[0.12] bg-[#0B0E14] p-[2px] transition-colors focus-visible:outline-2 focus-visible:outline-[#34D399] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45',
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
            'pointer-events-none block h-3 w-3 rounded-full transition-colors',
            checked ? ACTIVE_THUMB[tone] : 'bg-[#64748B]',
          )}
        />
      </RadixSwitch.Thumb>
    </RadixSwitch.Root>
  );
}
