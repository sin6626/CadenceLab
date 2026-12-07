import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Popover as RadixPopover } from 'radix-ui';
import { motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { drawerSpring, popoverMotionVariants } from '../../lib/motion';

export const Popover = RadixPopover.Root;
export const PopoverTrigger = RadixPopover.Trigger;
export const PopoverClose = RadixPopover.Close;

export interface PopoverContentProps
  extends Omit<ComponentPropsWithoutRef<typeof RadixPopover.Content>, 'children'> {
  readonly children?: ReactNode;
}

export function PopoverContent({
  className,
  align = 'end',
  sideOffset = 8,
  children,
  ...props
}: PopoverContentProps) {
  return (
    <RadixPopover.Portal>
      <RadixPopover.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
        asChild
        {...props}
      >
        <motion.div
          variants={popoverMotionVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          transition={drawerSpring}
          className={cn(
            'z-50 w-80 max-w-[calc(100vw-24px)] rounded-lg border border-[#334155] bg-[#12171F]/98 p-4 text-[#F1F5F9] shadow-[0_18px_48px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-md focus:outline-none',
            className,
          )}
        >
          {children}
        </motion.div>
      </RadixPopover.Content>
    </RadixPopover.Portal>
  );
}
