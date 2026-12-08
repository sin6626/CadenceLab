import type { ComponentPropsWithoutRef, Ref } from 'react';
import { Slider as RadixSlider } from 'radix-ui';
import { cn } from '../../lib/cn';

export interface SliderProps extends ComponentPropsWithoutRef<typeof RadixSlider.Root> {
  readonly ref?: Ref<HTMLSpanElement>;
}

export function Slider({
  ref,
  className,
  'aria-label': ariaLabel,
  ...props
}: SliderProps) {
  return (
    <RadixSlider.Root
      ref={ref}
      aria-label={ariaLabel}
      className={cn(
        'relative flex w-full touch-none select-none items-center py-1 cursor-pointer',
        className,
      )}
      {...props}
    >
      <RadixSlider.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-white/[0.08]">
        <RadixSlider.Range className="absolute h-full bg-gradient-to-r from-[#34D399] to-[#38BDF8]" />
      </RadixSlider.Track>
      <RadixSlider.Thumb
        aria-label={ariaLabel}
        className="block h-3.5 w-3.5 rounded-full border border-[#34D399]/80 bg-[#F4F7FB] shadow-[0_2px_8px_rgba(0,0,0,0.65)] transition-transform hover:scale-115 focus-visible:outline-2 focus-visible:outline-[#34D399] focus-visible:outline-offset-2"
      />
    </RadixSlider.Root>
  );
}
