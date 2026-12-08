import type { ReactNode } from 'react';
import { Tooltip as RadixTooltip } from 'radix-ui';
import { cn } from '../../lib/cn';

export const TooltipProvider = RadixTooltip.Provider;
export const TooltipRoot = RadixTooltip.Root;
export const TooltipTrigger = RadixTooltip.Trigger;

export function Tooltip({
  content,
  children,
  side = 'top',
  align = 'center',
  className,
}: {
  readonly content: ReactNode;
  readonly children: ReactNode;
  readonly side?: 'top' | 'bottom' | 'left' | 'right';
  readonly align?: 'start' | 'center' | 'end';
  readonly className?: string;
}) {
  return (
    <RadixTooltip.Root>
      <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
      <RadixTooltip.Portal>
        <RadixTooltip.Content
          side={side}
          align={align}
          sideOffset={6}
          collisionPadding={12}
          className={cn(
            'z-50 max-w-[268px] rounded-lg border border-white/[0.12] bg-[#0F141E]/96 px-2.5 py-1.5 text-[11px] leading-snug text-[#E2E8F0] shadow-[0_12px_32px_rgba(0,0,0,0.6)] backdrop-blur-md',
            className,
          )}
        >
          {content}
          <RadixTooltip.Arrow className="fill-[#1E293B]" width={9} height={5} />
        </RadixTooltip.Content>
      </RadixTooltip.Portal>
    </RadixTooltip.Root>
  );
}
