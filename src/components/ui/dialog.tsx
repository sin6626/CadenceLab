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
                className="fixed inset-0 z-50 bg-[#141518]/36 backdrop-blur-sm"
              />
            </RadixDialog.Overlay>

            <RadixDialog.Content asChild forceMount>
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={drawerSpring}
                className={cn(
                  'fixed left-1/2 top-1/2 z-50 w-[min(560px,calc(100vw-24px))] max-h-[85vh] overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-[#E2DFD6] bg-white p-5 sm:p-6 text-[#141518] shadow-[0_24px_64px_-12px_rgba(20,21,24,0.24),0_2px_6px_rgba(20,21,24,0.06)] focus:outline-none',
                  className,
                )}
              >
                <div className="flex items-start justify-between gap-3 border-b border-[#EAE7DF] pb-3.5 mb-4">
                  <div className="space-y-1">
                    <RadixDialog.Title className="font-display text-base font-semibold text-[#141518]">
                      {title}
                    </RadixDialog.Title>
                    {description && (
                      <RadixDialog.Description className="text-xs text-[#4B505B]">
                        {description}
                      </RadixDialog.Description>
                    )}
                  </div>
                  <RadixDialog.Close
                    aria-label="Close dialog"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5E2D9] bg-[#FAF9F5] text-[#4B505B] hover:text-[#141518] hover:border-[#CFCBC0] hover:bg-[#ECEAE3] transition-colors"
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
