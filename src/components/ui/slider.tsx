import type { ComponentPropsWithoutRef, Ref } from 'react';
import { Slider as RadixSlider } from 'radix-ui';
import { cn } from '../../lib/cn';

export interface SliderProps extends ComponentPropsWithoutRef<typeof RadixSlider.Root> {
  readonly ref?: Ref<HTMLSpanElement>;
}

export function Slider({ ref, className, ...props }: SliderProps) {
  return (
    <RadixSlider.Root
      ref={ref}
      className={cn(
        'relative flex w-full touch-none select-none items-center py-1 cursor-pointer',
        className,
      )}
      {...props}
    >
      <RadixSlider.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-[#1C232E] border border-[#273140]">
        <RadixSlider.Range className="absolute h-full bg-gradient-to-r from-[#2EE6A6]/80 to-[#4CC9F0]" />
      </RadixSlider.Track>
      <RadixSlider.Thumb className="block h-3.5 w-3.5 rounded-full border border-[#2EE6A6] bg-[#F1F5F9] shadow-[0_1px_6px_rgba(0,0,0,0.6)] transition-transform hover:scale-115 focus-visible:outline-2 focus-visible:outline-[#2EE6A6] focus-visible:outline-offset-2" />
    </RadixSlider.Root>
  );
}
