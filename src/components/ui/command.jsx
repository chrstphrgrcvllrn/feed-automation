import * as React from 'react'
import { Command as CommandPrimitive } from 'cmdk'
import { MagnifyingGlassIcon as Search } from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'

const Command = ({ className, ...props }) => (
  <CommandPrimitive data-slot="command" className={cn('flex h-full w-full flex-col overflow-hidden rounded-md bg-popover text-popover-foreground', className)} {...props} />
)

const CommandInput = ({ className, ...props }) => (
  <div className="flex h-9 items-center gap-2 border-b px-3">
    <Search className="size-4 shrink-0 opacity-50" />
    <CommandPrimitive.Input data-slot="command-input"
      className={cn('flex h-9 w-full bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50', className)} {...props} />
  </div>
)

const CommandList = ({ className, ...props }) => <CommandPrimitive.List data-slot="command-list" className={cn('max-h-[260px] scroll-py-1 overflow-y-auto overflow-x-hidden', className)} {...props} />
const CommandEmpty = (props) => <CommandPrimitive.Empty className="py-6 text-center text-sm text-muted-foreground" {...props} />
const CommandGroup = ({ className, ...props }) => (
  <CommandPrimitive.Group className={cn('overflow-hidden p-1 text-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-muted-foreground', className)} {...props} />
)
const CommandItem = ({ className, ...props }) => (
  <CommandPrimitive.Item data-slot="command-item"
    className={cn("relative flex cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0", className)} {...props} />
)

export { Command, CommandInput, CommandList, CommandEmpty, CommandGroup, CommandItem }
