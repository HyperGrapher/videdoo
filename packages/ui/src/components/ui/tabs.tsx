"use client"

import * as React from "react"
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs"

import { cn } from "cn"

type TabsVariant = "pill" | "underline"

const TabsVariantContext = React.createContext<TabsVariant>("pill")

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

/**
 * `pill` (default): segmented look on a muted track. `underline` (spec §5): tabs on a hairline with a
 * 3 px brand-emphasis bar that slides to the active tab (Base UI's indicator, moved with CSS).
 */
function TabsList({
  className,
  variant = "pill",
  children,
  ...props
}: TabsPrimitive.List.Props & { variant?: TabsVariant }) {
  return (
    <TabsVariantContext.Provider value={variant}>
      <TabsPrimitive.List
        data-slot="tabs-list"
        data-variant={variant}
        className={cn(
          variant === "underline"
            ? "relative flex w-full items-stretch gap-1 border-b text-muted-foreground"
            : "inline-flex w-fit items-center gap-1 rounded-lg bg-muted p-1 text-foreground/75",
          className
        )}
        {...props}
      >
        {children}
        {variant === "underline" ? (
          <TabsPrimitive.Indicator
            data-slot="tabs-indicator"
            className="absolute bottom-0 left-0 h-[3px] w-(--active-tab-width) translate-x-(--active-tab-left) rounded-t-full bg-brand-emphasis transition-[translate,width] duration-base ease-out-soft"
          />
        ) : null}
      </TabsPrimitive.List>
    </TabsVariantContext.Provider>
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  const variant = React.useContext(TabsVariantContext)
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        variant === "underline"
          ? "inline-flex h-11 items-center justify-center gap-1.5 rounded-t-lg px-3 text-sm font-medium whitespace-nowrap outline-none transition-colors duration-fast hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset data-active:text-brand-emphasis"
          : "inline-flex items-center justify-center rounded-md px-3 py-1 text-sm font-medium whitespace-nowrap outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-active:bg-background data-active:text-foreground data-active:shadow-sm",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
