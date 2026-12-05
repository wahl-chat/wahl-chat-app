'use client';
import { cn } from '@/lib/utils';
import type { Transition } from 'motion/react';
import * as motion from 'motion/react-m';

type BorderTrailProps = {
  className?: string;
  size?: number;
  transition?: Transition;
  delay?: number;
  onAnimationComplete?: () => void;
  style?: React.CSSProperties;
  /** Run counterclockwise; the rect() path itself runs clockwise. */
  reverse?: boolean;
};

export function BorderTrail({
  className,
  size = 60,
  transition,
  delay,
  onAnimationComplete,
  style,
  reverse = false,
}: BorderTrailProps) {
  const BASE_TRANSITION = {
    repeat: Number.POSITIVE_INFINITY,
    duration: 5,
    ease: 'linear' as const,
  };

  // The mask hides the square off the border, but only clipping stops it
  // from widening the page while it passes the edge: on phones that zooms
  // the page out and skews the scroll lock's scrollbar gap.
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] border border-transparent [mask-clip:padding-box,border-box] [mask-composite:intersect] [mask-image:linear-gradient(transparent,transparent),linear-gradient(#000,#000)]">
      <motion.div
        className={cn('absolute aspect-square bg-zinc-500', className)}
        style={{
          width: size,
          offsetPath: `rect(0 auto auto 0 round ${size}px)`,
          ...style,
        }}
        animate={{
          offsetDistance: reverse ? ['100%', '0%'] : ['0%', '100%'],
        }}
        transition={{
          ...(transition ?? BASE_TRANSITION),
          delay: delay,
        }}
        onAnimationComplete={onAnimationComplete}
      />
    </div>
  );
}
