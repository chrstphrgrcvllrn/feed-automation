import * as React from 'react'
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

const ToggleGroup = ({ className, ...props }) => (
  <ToggleGroupPrimitive.Root className={cn('inline-flex w-max overflow-hidden rounded-md border bg-background shadow-xs', className)} {...props} />
)
const ToggleGroupItem = ({ className, ...props }) => (
  <ToggleGroupPrimitive.Item
    className={cn('cursor-pointer px-2.5 py-1 text-xs font-bold text-muted-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40 data-[state=on]:bg-foreground data-[state=on]:text-background', className)} {...props} />
)

export { ToggleGroup, ToggleGroupItem }
