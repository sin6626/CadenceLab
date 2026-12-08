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
      <RadixSlider.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-[#DFDCD2]">
        <RadixSlider.Range className="absolute h-full bg-[#0F9D78]" />
      </RadixSlider.Track>
      <RadixSlider.Thumb
        aria-label={ariaLabel}
        className="block h-3.5 w-3.5 rounded-full border-[1.5px] border-[#141518] bg-white shadow-[0_1px_4px_rgba(20,21,24,0.24)] transition-transform hover:scale-115 focus-visible:outline-2 focus-visible:outline-[#0F9D78] focus-visible:outline-offset-2"
      />
    </RadixSlider.Root>
  );
}
