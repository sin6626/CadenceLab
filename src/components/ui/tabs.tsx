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
        'flex flex-col sm:inline-flex sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-1 rounded-lg border border-[#232B36] bg-[#0E1218] p-1 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]',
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
        'relative inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors select-none focus-visible:outline-2 focus-visible:outline-[#2EE6A6] focus-visible:outline-offset-2',
        active ? 'text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#E2E8F0]',
        className,
      )}
      {...props}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={snappySpring}
          className="absolute inset-0 rounded-md border border-[#2EE6A6]/45 bg-[#162226] shadow-[inset_0_1px_0_rgba(46,230,166,0.18)]"
          aria-hidden="true"
        />
      )}
      <span className="relative z-10 inline-flex w-full sm:w-auto items-center justify-between sm:justify-start gap-2">
        {children}
      </span>
    </RadixTabs.Trigger>
  );
}
