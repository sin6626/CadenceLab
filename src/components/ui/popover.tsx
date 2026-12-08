import {
  createContext,
  useContext,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from 'react';
import { Popover as RadixPopover } from 'radix-ui';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '../../lib/cn';
import { drawerSpring, popoverMotionVariants } from '../../lib/motion';

const PopoverOpenContext = createContext<boolean>(false);

export interface PopoverProps extends ComponentPropsWithoutRef<typeof RadixPopover.Root> {}

export function Popover({
  open: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  children,
  ...props
}: PopoverProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = controlledOpen !== undefined ? controlledOpen : uncontrolledOpen;

  const handleOpenChange = (next: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  return (
    <PopoverOpenContext.Provider value={isOpen}>
      <RadixPopover.Root open={isOpen} onOpenChange={handleOpenChange} {...props}>
        {children}
      </RadixPopover.Root>
    </PopoverOpenContext.Provider>
  );
}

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
  const isOpen = useContext(PopoverOpenContext);

  return (
    <AnimatePresence>
      {isOpen && (
        <RadixPopover.Portal forceMount>
          <RadixPopover.Content
            align={align}
            sideOffset={sideOffset}
            collisionPadding={12}
            forceMount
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
                'z-50 w-80 max-w-[calc(100vw-24px)] rounded-2xl border border-[#E2DFD6] bg-white p-4 text-[#141518] shadow-[0_18px_44px_-10px_rgba(20,21,24,0.18),0_2px_8px_rgba(20,21,24,0.06)] focus:outline-none',
                className,
              )}
            >
              {children}
            </motion.div>
          </RadixPopover.Content>
        </RadixPopover.Portal>
      )}
    </AnimatePresence>
  );
}
