import type { ReactNode } from 'react';
import { Dialog as RadixDialog } from 'radix-ui';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';
import { drawerSpring, overlayMotionVariants } from '../../lib/motion';

export interface DialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly trigger?: ReactNode;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly className?: string;
}

export function Dialog({
  open,
  onOpenChange,
  trigger,
  title,
  description,
  children,
  className,
}: DialogProps) {
  return (
    <RadixDialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <RadixDialog.Trigger asChild>{trigger}</RadixDialog.Trigger>}
      <AnimatePresence>
        {open && (
          <RadixDialog.Portal forceMount>
            <RadixDialog.Overlay asChild forceMount>
              <motion.div
                variants={overlayMotionVariants}
                initial="initial"
                animate="animate"
                exit="exit"
                transition={{ duration: 0.16 }}
                className="fixed inset-0 z-50 bg-[#04060A]/78 backdrop-blur-md"
              />
            </RadixDialog.Overlay>

            <RadixDialog.Content asChild forceMount>
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={drawerSpring}
                className={cn(
                  'fixed left-1/2 top-1/2 z-50 w-[min(560px,calc(100vw-24px))] max-h-[85vh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/[0.12] bg-[#111620] p-5 shadow-[0_28px_80px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(255,255,255,0.08)] focus:outline-none',
                  className,
                )}
              >
                <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] pb-3.5 mb-4">
                  <div className="space-y-1">
                    <RadixDialog.Title className="font-display text-base font-semibold text-[#F4F7FB]">
                      {title}
                    </RadixDialog.Title>
                    {description && (
                      <RadixDialog.Description className="text-xs text-[#94A3B8]">
                        {description}
                      </RadixDialog.Description>
                    )}
                  </div>
                  <RadixDialog.Close
                    aria-label="Close dialog"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-[#94A3B8] hover:text-white hover:border-white/[0.16] hover:bg-white/[0.08] transition-colors"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </RadixDialog.Close>
                </div>

                {children}
              </motion.div>
            </RadixDialog.Content>
          </RadixDialog.Portal>
        )}
      </AnimatePresence>
    </RadixDialog.Root>
  );
}
