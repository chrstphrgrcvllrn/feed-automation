import * as React from 'react'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

const Tabs = TabsPrimitive.Root

const TabsList = ({ className, ...props }) => (
  <TabsPrimitive.List data-slot="tabs-list" className={cn('inline-flex w-fit items-center gap-1 rounded-lg bg-muted p-[3px] text-muted-foreground', className)} {...props} />
)
const TabsTrigger = ({ className, ...props }) => (
  <TabsPrimitive.Trigger data-slot="tabs-trigger"
    className={cn('inline-flex h-[30px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-3 text-[13px] font-medium text-muted-foreground outline-none transition-[color,box-shadow] hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:border-input data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm', className)} {...props} />
)

export { Tabs, TabsList, TabsTrigger }
