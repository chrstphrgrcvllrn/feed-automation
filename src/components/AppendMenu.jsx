import { useState } from 'react'
import { XMarkIcon as X } from '@heroicons/react/24/outline'
import Select from './Select.jsx'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const Field = ({ label, children }) => <div className="grid gap-1.5"><Label className="text-xs font-semibold text-muted-foreground">{label}</Label>{children}</div>

/** Toolbar popover: append text to, or overwrite, a column's value for the filtered / ticked rows. */
export default function AppendMenu({ columns, filtered, selected, ops, example, onApply, onRemove }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [override, setOverride] = useState(false)
  const [column, setColumn] = useState('')
  const [scope, setScope] = useState('filtered')
  const useSel = scope === 'selected' && selected.count > 0
  const target = useSel ? selected : filtered
  const col = column || columns[0]?.name || ''
  const sample = example(col)
  const apply = () => {
    if ((!text && !override) || !col || !target.count) return
    onApply({ column: col, text, ids: target.ids, ...(override ? { override: true } : {}) })
    setText('')
  }


return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" title="Append text to, or overwrite, a column on the filtered or ticked rows">
          Append / Override…{ops.length > 0 && <Badge variant="count">{ops.length}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-[360px] gap-3" aria-label="Append text to a column">
        <strong className="text-sm">{override ? 'Override a column' : 'Append text to a column'}</strong>
        <Field label="Mode">
          <Select value={override ? 'override' : 'append'} onChange={(e) => setOverride(e.target.value === 'override')}>
            <option value="append">Append to the end of the value</option>
            <option value="override">Override (replace the whole value)</option>
          </Select>
        </Field>
        <Field label={override ? 'Set it to' : 'Append this'}>
          <Input type="text" autoFocus value={text} placeholder={override ? 'new value (blank clears the cell)' : 'e.g. _v2'} onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && apply()} />
        </Field>
        <Field label="to this column">
          <Select value={col} onChange={(e) => setColumn(e.target.value)}>
            {columns.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="on">
          <Select value={useSel ? 'selected' : 'filtered'} onChange={(e) => setScope(e.target.value)}>
            <option value="filtered">{filtered.count} {filtered.isFiltered ? 'filtered' : 'visible'} row{filtered.count === 1 ? '' : 's'}</option>
            {selected.count > 0 && <option value="selected">{selected.count} ticked row{selected.count === 1 ? '' : 's'}</option>}
          </Select>
        </Field>
        {(text || override) && sample != null && <p className="break-all text-xs text-muted-foreground">e.g. <code>{sample || '(blank)'}</code> → <code>{override ? text : `${sample}${text}`}</code></p>}
        {!filtered.isFiltered && !useSel && <p className="text-xs text-muted-foreground">No filter is active, so this would change every row.</p>}
        <Button size="sm" disabled={(!text && !override) || !col || !target.count} onClick={apply}>
          {override ? 'Override' : 'Append to'} {target.count} row{target.count === 1 ? '' : 's'}
        </Button>
        {ops.length > 0 && (
          <div className="grid gap-1 border-t pt-2">
            <span className="text-xs text-muted-foreground">Applied appends / overrides</span>
            <ul className="m-0 max-h-36 list-none overflow-auto p-0">
              {ops.map((o, i) => (
                <li key={i} className="flex items-center justify-between gap-2 border-t py-1 text-[12.5px] first:border-t-0">
                  <span>{o.override ? <em>set </em> : null}<code>{o.text || '(blank)'}</code> → <strong>{o.column}</strong> <span className="text-muted-foreground">· {o.ids.length} rows</span></span>
                  <Button variant="ghost" size="icon-sm" aria-label="Undo this append" title="Undo" onClick={() => onRemove(i)}><X /></Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
