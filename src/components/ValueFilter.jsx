import { useMemo, useState } from 'react'
import { FunnelIcon } from '@heroicons/react/24/outline'
import { FunnelIcon as FunnelSolid } from '@heroicons/react/24/solid'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

/**
 * Excel-style column filter: a funnel button that opens a checklist of the column's distinct values.
 * `selected` is undefined (no filter) or a Set of allowed values.
 */
export default function ValueFilter({ label, values, selected, onChange }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const active = selected !== undefined

  const entries = useMemo(() => [...values.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), undefined, { numeric: true })), [values])
  const shown = entries.filter(([v]) => v.toLowerCase().includes(q.trim().toLowerCase()))
  const isOn = (v) => (active ? selected.has(v) : true)
  const commit = (set) => onChange(set.size === values.size ? undefined : set)
  const toggle = (v) => {
    const next = new Set(active ? selected : values.keys())
    next.has(v) ? next.delete(v) : next.add(v)
    commit(next)
  }

  return (
    <Popover open={open} onOpenChange={(o) => { if (o) setQ(''); setOpen(o) }}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" className={cn('size-[22px] shrink-0 text-muted-foreground', active && 'bg-primary/10 text-primary')}
          title={active ? `Filtered: ${selected.size} of ${values.size} values` : `Filter ${label}`}
          aria-label={`Filter ${label} by value`} onMouseDown={(e) => e.stopPropagation()}>
          {active ? <FunnelSolid className="size-3.5" /> : <FunnelIcon className="size-3.5" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="grid w-[268px] gap-2 font-normal normal-case tracking-normal" aria-label={`Filter ${label}`}>
        <div className="flex items-baseline justify-between gap-2"><strong className="truncate text-sm">{label}</strong><span className="shrink-0 text-xs text-muted-foreground">{active ? `${selected.size} of ${values.size}` : `${values.size} values`}</span></div>
        <Input type="text" autoFocus placeholder="Search values" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="flex gap-1">
          <Button variant="link" size="xs" className="px-1" onClick={() => commit(new Set([...(active ? selected : []), ...shown.map(([v]) => v)]))}>Select {q ? 'shown' : 'all'}</Button>
          <Button variant="link" size="xs" className="px-1" onClick={() => { const next = new Set(active ? selected : values.keys()); shown.forEach(([v]) => next.delete(v)); onChange(next) }}>Clear {q ? 'shown' : 'all'}</Button>
          {active && <Button variant="link" size="xs" className="px-1" onClick={() => onChange(undefined)}>Reset</Button>}
        </div>
        <ul className="m-0 max-h-60 list-none overflow-auto p-0">
          {shown.map(([v, n]) => (
            <li key={v} className="group flex items-center gap-1 rounded-md hover:bg-accent">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1.5 text-[13px]">
                <Checkbox checked={isOn(v)} onCheckedChange={() => toggle(v)} />
                <span className="min-w-0 flex-1 truncate" title={v}>{v || '(blank)'}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{n}</span>
              </label>
              {/* "Only": keep just this value; if it is already the only one, the same button brings everything back */}
              {active && selected.size === 1 && selected.has(v)
                ? <Button variant="ghost" size="xs" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" title="Show all values again" onClick={() => onChange(undefined)}>All</Button>
                : <Button variant="ghost" size="xs" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" title={`Show only “${v || '(blank)'}”`} aria-label={`Only ${v || '(blank)'}`} onClick={() => onChange(values.size === 1 ? undefined : new Set([v]))}>Only</Button>}
            </li>
          ))}
          {!shown.length && <li className="px-2 py-2 text-xs text-muted-foreground">No values</li>}
        </ul>
      </PopoverContent>
    </Popover>
  )
}
