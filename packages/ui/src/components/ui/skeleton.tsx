import { cn } from "cn"

/**
 * Placeholder of the same shape as the content (spec §11). A soft sweep runs every 1.4 s; under
 * reduced motion it is plain muted gray. Hidden from assistive technology: the region that loads
 * says "Loading" once (see SkeletonBlock in patterns).
 */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn("rounded-md bg-muted bg-linear-to-r from-transparent via-foreground/6 to-transparent bg-size-[200%_100%] bg-no-repeat animate-shimmer motion-reduce:animate-none motion-reduce:bg-none", className)}
      {...props}
    />
  )
}

export { Skeleton }
