import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Tabs as RadixTabs } from 'radix-ui';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { snappySpring } from '../../lib/motion';

export const Tabs = RadixTabs.Root;
export const TabsContent = RadixTabs.Content;

export function TabsList({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof RadixTabs.List>) {
  return (
    <RadixTabs.List
      className={cn(
        'flex flex-col sm:inline-flex sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-1 rounded-xl border border-white/[0.07] bg-[#0C0F16] p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]',
        className,
      )}
      {...props}
    />
  );
}

export interface TabsTriggerProps
  extends Omit<ComponentPropsWithoutRef<typeof RadixTabs.Trigger>, 'children'> {
  readonly active?: boolean;
  readonly layoutId?: string;
  readonly children: ReactNode;
}

export function TabsTrigger({
  active = false,
  layoutId = 'workspace-tab-pill',
  className,
  children,
  ...props
}: TabsTriggerProps) {
  return (
    <RadixTabs.Trigger
      className={cn(
        'relative inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-[13px] font-medium transition-colors select-none focus-visible:outline-2 focus-visible:outline-[#34D399] focus-visible:outline-offset-2',
        active ? 'text-[#F4F7FB]' : 'text-[#94A3B8] hover:text-[#E2E8F0]',
        className,
      )}
      {...props}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={snappySpring}
          className="absolute inset-0 rounded-lg border border-white/[0.11] bg-[#161E2C] shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_2px_10px_rgba(0,0,0,0.3)]"
          aria-hidden="true"
        />
      )}
      <span className="relative z-10 inline-flex w-full sm:w-auto items-center justify-between sm:justify-start gap-2">
        {children}
      </span>
    </RadixTabs.Trigger>
  );
}
