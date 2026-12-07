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
  mint: 'data-[state=checked]:bg-[#2EE6A6]/25 data-[state=checked]:border-[#2EE6A6]/70',
  cyan: 'data-[state=checked]:bg-[#4CC9F0]/25 data-[state=checked]:border-[#4CC9F0]/70',
  coral: 'data-[state=checked]:bg-[#FF5A67]/25 data-[state=checked]:border-[#FF5A67]/70',
  amber: 'data-[state=checked]:bg-[#F5A623]/25 data-[state=checked]:border-[#F5A623]/70',
};

const ACTIVE_THUMB: Record<SwitchTone, string> = {
  mint: 'bg-[#2EE6A6] shadow-[0_0_8px_rgba(46,230,166,0.55)]',
  cyan: 'bg-[#4CC9F0] shadow-[0_0_8px_rgba(76,201,240,0.55)]',
  coral: 'bg-[#FF5A67] shadow-[0_0_8px_rgba(255,90,103,0.55)]',
  amber: 'bg-[#F5A623] shadow-[0_0_8px_rgba(245,166,35,0.55)]',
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
        'peer inline-flex h-[18px] w-[32px] shrink-0 cursor-pointer items-center rounded-full border border-[#2E3846] bg-[#0C0F14] p-[2px] transition-colors focus-visible:outline-2 focus-visible:outline-[#2EE6A6] focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-45',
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
