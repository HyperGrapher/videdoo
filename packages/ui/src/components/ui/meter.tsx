import { Meter as MeterPrimitive } from "@base-ui/react/meter"
import { cn } from "cn"

/**
 * A measured value in a known range (spec §5: KPI rings, profile completeness). Not for task
 * progress, which is `Progress`. Base UI gives it role="meter" and the aria values; pass a label
 * with `aria-label` or a `MeterLabel` child.
 */
function Meter({ className, children, ...props }: MeterPrimitive.Root.Props) {
  return (
    <MeterPrimitive.Root
      data-slot="meter"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}
      {...props}
    >
      {children}
      <MeterPrimitive.Track
        data-slot="meter-track"
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <MeterPrimitive.Indicator
          data-slot="meter-indicator"
          className="h-full rounded-full bg-brand transition-[width] duration-slow ease-out-soft"
        />
      </MeterPrimitive.Track>
    </MeterPrimitive.Root>
  )
}

function MeterLabel({ className, ...props }: MeterPrimitive.Label.Props) {
  return (
    <MeterPrimitive.Label
      data-slot="meter-label"
      className={cn("text-sm font-medium", className)}
      {...props}
    />
  )
}

function MeterValue({ className, ...props }: MeterPrimitive.Value.Props) {
  return (
    <MeterPrimitive.Value
      data-slot="meter-value"
      className={cn("ml-auto text-sm text-muted-foreground tabular-nums", className)}
      {...props}
    />
  )
}

const RING_RADIUS = 16
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

/**
 * The same meter drawn as a ring, with the children (usually the value) in the middle. The ring is
 * decoration; the meter role and values are on the root.
 */
function MeterRing({
  className,
  children,
  value,
  min = 0,
  max = 100,
  size = 48,
  ...props
}: Omit<MeterPrimitive.Root.Props, "children"> & {
  children?: React.ReactNode
  size?: number
}) {
  const share = max > min ? Math.min(1, Math.max(0, ((value ?? min) - min) / (max - min))) : 0
  return (
    <MeterPrimitive.Root
      data-slot="meter-ring"
      value={value}
      min={min}
      max={max}
      className={cn("relative inline-grid shrink-0 place-items-center", className)}
      style={{ width: size, height: size }}
      {...props}
    >
      <svg viewBox="0 0 40 40" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="20" cy="20" r={RING_RADIUS} fill="none" strokeWidth="4" className="stroke-muted" />
        <circle
          cx="20"
          cy="20"
          r={RING_RADIUS}
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={RING_LENGTH}
          strokeDashoffset={RING_LENGTH * (1 - share)}
          className="stroke-brand transition-[stroke-dashoffset] duration-slow ease-out-soft"
        />
      </svg>
      <span className="relative text-caption font-medium tabular-nums">{children}</span>
    </MeterPrimitive.Root>
  )
}

export { Meter, MeterLabel, MeterValue, MeterRing }
