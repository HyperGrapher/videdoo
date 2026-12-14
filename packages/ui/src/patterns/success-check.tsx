import { cn } from '@videdoo/ui/lib/utils';
import { m, useReducedMotion } from '@videdoo/ui/motion';

/**
 * The success mark of spec §4.3: a check whose path draws in 400 ms inside a soft success circle.
 * Under reduced motion the finished check shows at once. Decorative; the text next to it says
 * what happened.
 */
export function SuccessCheck({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span
      data-slot="success-check"
      aria-hidden="true"
      className={cn(
        'grid size-16 place-items-center rounded-full bg-success-soft text-success-soft-foreground',
        className,
      )}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-8"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
      >
        <m.path
          d="M5 12.5l4.5 4.5L19 7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={
            reduce ? { duration: 0 } : { duration: 0.4, ease: [0.22, 1, 0.36, 1], delay: 0.1 }
          }
        />
      </svg>
    </span>
  );
}
