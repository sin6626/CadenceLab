import type { Transition } from 'motion/react';

/**
 * Shared studio-hardware physics spring presets.
 * Tuned for crisp, tactile instrument feedback without bouncy cartoon overshoot.
 */
export const snappySpring: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 36,
  mass: 0.72,
};

export const smoothSpring: Transition = {
  type: 'spring',
  stiffness: 340,
  damping: 32,
  mass: 0.9,
};

export const drawerSpring: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
  mass: 0.82,
};

export const tactileTap = {
  scale: 0.975,
} as const;

export const panelMotionVariants = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4, transition: { duration: 0.1 } },
} as const;

export const overlayMotionVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
} as const;

export const popoverMotionVariants = {
  initial: { opacity: 0, scale: 0.96, y: -4 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, y: -4 },
} as const;
