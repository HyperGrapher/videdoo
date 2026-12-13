import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { cn } from '@videdoo/ui/lib/utils';
import { durations, easings } from './transitions';

const ROLL = { duration: durations.slow, ease: easings.outSoft };

/**
 * A number that rolls when it changes (spec §4.3 "Number roll"): the new value slides in from
 * below when it grows and from above when it shrinks, 320 ms; instant under reduced motion.
 * Screen readers get the final text only (the moving copies are hidden from them).
 */
export function AnimatedNumber({
  value,
  format = (n) => String(n),
  className,
}: {
  value: number;
  /** Turns the number into text (credits, currency, percent). Use the shared money helpers. */
  format?: (value: number) => string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  // Direction of the last change, 1 up and -1 down, kept with React's "previous value in state"
  // pattern so it is known in the same render as the new value.
  const [previous, setPrevious] = useState(value);
  const [direction, setDirection] = useState<1 | -1>(1);
  if (previous !== value) {
    setPrevious(value);
    setDirection(value >= previous ? 1 : -1);
  }
  const text = format(value);

  return (
    <span
      data-slot="animated-number"
      className={cn('relative inline-flex tabular-nums', className)}
    >
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className="relative inline-flex overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout" custom={direction}>
          <m.span
            key={text}
            custom={direction}
            initial={reduce ? false : { y: `${direction * 100}%`, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={
              reduce
                ? { opacity: 0, transition: { duration: 0 } }
                : { y: `${direction * -100}%`, opacity: 0 }
            }
            transition={reduce ? { duration: 0 } : ROLL}
            className="inline-block whitespace-nowrap"
          >
            {text}
          </m.span>
        </AnimatePresence>
      </span>
    </span>
  );
}
