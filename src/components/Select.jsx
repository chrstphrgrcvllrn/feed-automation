import { Children, useState } from 'react'
import { CheckIcon as Check, ChevronUpDownIcon as ChevronsUpDown } from '@heroicons/react/24/outline'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { cn } from '@/lib/utils'

const text = (children) => Children.toArray(children).join('')

/** Flatten <option>/<optgroup> children into [{ value, label, group }]. */
function parse(children, group = null, out = []) {
  Children.toArray(children).forEach((ch) => {
    if (!ch || typeof ch !== 'object') return
    if (ch.type === 'optgroup') parse(ch.props.children, ch.props.label, out)
    else if (ch.type === 'option') { const label = text(ch.props.children); out.push({ value: String(ch.props.value ?? label), label, group, disabled: ch.props.disabled }) }
    else if (ch.props?.children) parse(ch.props.children, group, out)
  })
  return out
}

const match = (id, search) => (id.slice(id.indexOf('|') + 1).toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)

/**
 * shadcn combobox (Popover + Command) with the same API as a native <select>:
 * <option>/<optgroup> children, onChange({ target: { value } }). Click it, then type to filter.
 */
export default function Select({ value, onChange, children, className = '', title, disabled, placeholder = 'Search…', ...rest }) {
  const options = parse(children)
  const cur = String(value ?? '')
  const current = options.find((o) => o.value === cur)
  const [open, setOpen] = useState(false)
  const groups = [...new Set(options.map((o) => o.group))]

  const item = (o) => (
    <CommandItem key={o.value} value={`${options.indexOf(o)}|${o.label}`} disabled={o.disabled}
      onSelect={() => { setOpen(false); if (o.value !== cur) onChange?.({ target: { value: o.value } }) }}>
      <span className="min-w-0 flex-1 break-words">{o.label}</span>
      {o.value === cur && <Check className="ml-auto" />}
    </CommandItem>
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" role="combobox" aria-expanded={open} disabled={disabled} title={title} data-slot="select-trigger"
          className={cn(
            'inline-flex h-9 w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-md border border-input bg-background px-3 text-left text-sm font-normal shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
            !cur && 'text-muted-foreground', className,
          )} {...rest}>
          <span className="truncate">{current?.label ?? ''}</span>
          <ChevronsUpDown className="size-3.5 shrink-0 opacity-50" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-(--radix-popover-trigger-width) min-w-[180px] p-0">
        <Command filter={match}>
          <CommandInput placeholder={placeholder} />
          <CommandList>
            <CommandEmpty>No matches</CommandEmpty>
            {groups.map((g) => g
              ? <CommandGroup key={g} heading={g}>{options.filter((o) => o.group === g).map(item)}</CommandGroup>
              : <CommandGroup key="__none">{options.filter((o) => !o.group).map(item)}</CommandGroup>)}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
