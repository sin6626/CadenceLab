import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Tabs as RadixTabs } from 'radix-ui';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { snappySpring } from '../../lib/motion';

export const Tabs = RadixTabs.Root;

export function TabsContent({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof RadixTabs.Content>) {
  return (
    <RadixTabs.Content
      className={cn('[overflow-anchor:none] focus:outline-none', className)}
      {...props}
    />
  );
}

export function TabsList({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof RadixTabs.List>) {
  return (
    <RadixTabs.List
      className={cn(
        'flex flex-col sm:inline-flex sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-1 rounded-2xl border border-[#E2DFD6] bg-[#ECEAE3] p-1 shadow-[inset_0_1px_2px_rgba(20,21,24,0.06)]',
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
        'relative inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-[13px] font-medium transition-colors select-none focus-visible:outline-2 focus-visible:outline-[#0F9D78] focus-visible:outline-offset-2',
        active ? 'text-[#141518] font-semibold' : 'text-[#525866] hover:text-[#141518]',
        className,
      )}
      {...props}
    >
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={snappySpring}
          className="absolute inset-0 rounded-xl border border-[#E5E2D9] bg-white shadow-[0_1px_2px_rgba(20,21,24,0.06),0_4px_12px_-4px_rgba(20,21,24,0.10)]"
          aria-hidden="true"
        />
      )}
      <span className="relative z-10 inline-flex w-full sm:w-auto items-center justify-between sm:justify-start gap-2">
        {children}
      </span>
    </RadixTabs.Trigger>
  );
}
