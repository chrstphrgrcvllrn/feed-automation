import { useEffect, useMemo, useRef, useState } from 'react'
import ValueFilter from './ValueFilter.jsx'
import { expand, unknownTokens } from '../lib/mapping.js'
import Select from './Select.jsx'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

// pasted patterns often arrive wrapped in quotes / with stray line breaks
const cleanPattern = (p) => p.replace(/[\r\n]+/g, '').trim().replace(/^["'“”]+|["'“”]+$/g, '')

function diff(a, b) {
  let s = 0
  while (s < a.length && s < b.length && a[s] === b[s]) s++
  let e = 0
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++
  const part = (t) => [t.slice(0, s), t.slice(s, t.length - e), t.slice(t.length - e)]
  return [part(a), part(b)]
}

const Marked = ({ parts }) => (
  <>
    {parts[0]}
    {parts[1] && <mark>{parts[1]}</mark>}
    {parts[2]}
  </>
)

/**
 * Label check for ONE feed tab. Every output row of the tab gets a checkbox; only ticked rows are
 * compared. `ids[i]` is the matrix row the output row was built from (used to evaluate the macro).
 */
export default function LabelCheck({ matrix, sheet, rows, ids, generated, pattern, onPattern, target, onTarget, picks, onPicks, lookups = [], overrides = {}, onOverride, widths = {}, onWidth }) {
  const [onlyProblems, setOnlyProblems] = useState(false)
  const last = useRef(null)
  const [vf, setVf] = useState({}) // value filters keyed by 'status' | column name
  useEffect(() => { setVf({}) }, [sheet.name])
  const clean = cleanPattern(pattern)
  // a tab's picked option is also usable as a token named after the tab, e.g. {brand} or {guide}
  const cols = useMemo(() => [...matrix.columns, ...lookups.map((l) => l.name).filter((n) => !matrix.columns.includes(n))], [matrix, lookups])
  const unknown = unknownTokens(cols, clean)
  // picks === undefined means "never touched on this tab" → every row is ticked
  const picked = useMemo(() => new Set(picks ?? ids), [picks, ids])
  const set = (next) => onPicks([...next])

  // resizable columns: widths are saved per tab under an "lc:" key so they never clash with the Preview widths
  const MIN_W = 60
  const dataCols = sheet.columns.slice(0, 2)
  const spec = [
    ...dataCols.map((c, k) => ({ key: `c:${c.name}`, def: k === 0 ? 300 : 120 })),
    ...lookups.map((lk) => ({ key: `l:${lk.name}`, def: 160 })),
    { key: 'status', def: 110 }, { key: 'cmp', def: 560 },
  ]
  const wOf = (key) => widths[`lc:${key}`] ?? spec.find((x) => x.key === key)?.def ?? 140
  const tableW = 36 + 44 + spec.reduce((n, x) => n + wOf(x.key), 0)
  const startResize = (e, key) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = wOf(key)
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const move = (ev) => onWidth?.(`lc:${key}`, Math.max(MIN_W, Math.round(startW + ev.clientX - startX)))
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  const grip = (key, label) => (
    <span className="resizer" role="separator" aria-label={`Resize ${label}`} title="Drag to resize · double-click to reset"
      onPointerDown={(e) => startResize(e, key)} onDoubleClick={() => onWidth?.(`lc:${key}`, null)} />
  )

  const items = useMemo(() => rows.map((r, v) => {
    const id = ids[v]
    let status = 'skipped'
    let expected = ''
    let actual = ''
    let d = null
    const overridden = lookups.some((lk) => overrides[id]?.[lk.name] != null)
    if (clean && target && generated) {
      // a row can be matched against a different option of a lookup tab (e.g. another audience)
      const row = { ...matrix.rows[id] }
      for (const lk of lookups) {
        const opt = lk.options.find((o) => o.value === overrides[id]?.[lk.name])
        if (opt) Object.assign(row, opt.values)
        if (!(lk.name in row)) row[lk.name] = opt ? opt.value : ''
      }
      expected = expand(cols, clean, row)
      actual = (row[target] ?? '').trim()
      status = !actual ? 'missing' : expected === actual ? 'ok' : 'wrong'
      if (status === 'wrong') d = diff(expected, actual)
    }
    return { v, id, cells: r, status, expected, actual, d, overridden }
  }), [rows, ids, clean, target, generated, matrix, lookups, overrides, cols])

  const chosen = items.filter((x) => picked.has(x.id))
  const count = (st) => chosen.filter((x) => x.status === st).length
  const ready = clean && target && generated
  const statusOf = (x) => (picked.has(x.id) ? (ready ? { ok: 'match', wrong: 'different', missing: 'blank' }[x.status] ?? '–' : '–') : 'skipped')
  const cellOf = (x, k) => x.cells[k] ?? ''
  const passesVf = (x) => Object.entries(vf).every(([key, set]) => set.has(key === '__status' ? statusOf(x) : cellOf(x, Number(key))))
  const distinct = (get) => { const m = new Map(); for (const x of items) m.set(get(x), (m.get(get(x)) ?? 0) + 1); return m }
  const setF = (key) => (set) => setVf((f) => { const n = { ...f }; if (set) n[key] = set; else delete n[key]; return n })
  const vfCount = Object.keys(vf).length
  const shown0 = items.filter(passesVf)
  const shown = onlyProblems ? shown0.filter((x) => picked.has(x.id) && (x.status === 'wrong' || x.status === 'missing')) : shown0
  const toggle = (v, on, shift) => {
    const next = new Set(picked)
    const [lo, hi] = shift && last.current != null ? [Math.min(last.current, v), Math.max(last.current, v)] : [v, v]
    for (let k = lo; k <= hi; k++) (on ? next.add(items[k].id) : next.delete(items[k].id))
    last.current = v
    set(next)
  }
  const allOn = items.length > 0 && chosen.length === items.length

  return (
    <div className="check">
      <div className="field">
        <Label>Label macro</Label>
        <Textarea rows={3} spellCheck={false} className="border-[var(--border-default)] font-mono text-[13px]" value={pattern} onChange={(e) => onPattern(e.target.value)}
          placeholder="{naming_campaignCode}_{naming_powertrain}_{naming_format}_{naming_dimensions}_…_{width}x{height}" />
      </div>
      {unknown.length > 0 && <p className="bad-token">Unknown column: {unknown.map((t) => `{${t}}`).join(' ')}</p>}

      <div className="field inline-field">
        <Label className="whitespace-nowrap">Compare against</Label>
        <Select className="h-8 w-[320px] max-w-full text-[13px]" value={target} aria-label="Compare against" onChange={(e) => onTarget(e.target.value)}>
          <option value="">— choose a matrix column —</option>
          {matrix.columns.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
      </div>

      {!generated && <div className="check-empty muted">“{sheet.name}” isn’t built from the matrix (nothing is mapped on it), so there are no matrix labels to check. Map columns on this tab first.</div>}
      {generated && !ready && <div className="check-empty muted">Paste a macro and choose the matrix column that holds the reporting label.</div>}

      {generated && (
        <>
          <div className="stats">
            <div className={`stat ${ready && chosen.length && count('ok') === chosen.length ? 'good' : ''}`}><b>{ready ? count('ok') : '–'}</b><span>match</span></div>
            <div className={`stat ${count('wrong') ? 'bad' : ''}`}><b>{ready ? count('wrong') : '–'}</b><span>different</span></div>
            <div className={`stat ${count('missing') ? 'warn' : ''}`}><b>{ready ? count('missing') : '–'}</b><span>blank in matrix</span></div>
            <div className="stat"><b>{chosen.length}</b><span>of {items.length} rows ticked</span></div>
            <div className="ml-auto flex items-center gap-3 self-center">
              <Label className="h-8 cursor-pointer gap-2 rounded-md border bg-background px-3 text-[13px] font-medium shadow-xs hover:bg-accent">
                <Switch checked={onlyProblems} onCheckedChange={setOnlyProblems} aria-label="Only problems" /> Only problems
              </Label>
              {vfCount > 0 && <Button variant="outline" size="sm" onClick={() => setVf({})}>Reset filters</Button>}
              <div className="flex gap-1.5">
                <Button variant="outline" size="sm" onClick={() => set(new Set())}>None</Button>
                <Button variant="outline" size="sm" onClick={() => set(new Set(ids))}>All</Button>
              </div>
            </div>
          </div>

          <div className="table-wrap check-table resizable">
            <table style={{ tableLayout: 'fixed', width: tableW }}>
              <colgroup>
                <col style={{ width: 36 }} /><col style={{ width: 44 }} />
                {spec.map((x) => <col key={x.key} style={{ width: wOf(x.key) }} />)}
              </colgroup>
              <thead>
                <tr>
                  <th className="chk"><Checkbox aria-label="Tick all rows" checked={allOn ? true : chosen.length > 0 ? 'indeterminate' : false}
                    onCheckedChange={() => set(!allOn ? new Set(ids) : new Set())} /></th>
                  <th>#</th>
                  {dataCols.map((c, k) => (
                    <th key={c.name}><span className="th-flex">{c.name}<ValueFilter label={c.name} values={distinct((x) => cellOf(x, k))} selected={vf[k]} onChange={setF(k)} /></span>{grip(`c:${c.name}`, c.name)}</th>
                  ))}
                  {lookups.map((lk) => (
                    <th key={lk.name} className="lk-th">
                      <span>{lk.label}</span>
                      <Select className="h-7 gap-1 px-2 text-xs" value="" aria-label={`Set ${lk.label} for all ticked rows`} title="Apply to all ticked rows"
                        onChange={(e) => e.target.value && onOverride(chosen.map((x) => x.id), lk.name, e.target.value === '__matrix__' ? null : e.target.value)}>
                        <option value="">set all ticked…</option>
                        <option value="__matrix__">↺ matrix value</option>
                        {lk.options.map((o) => <option key={o.value} value={o.value}>{o.value}</option>)}
                      </Select>
                      {grip(`l:${lk.name}`, lk.label)}
                    </th>
                  ))}
                  <th><span className="th-flex">Status<ValueFilter label="Status" values={distinct(statusOf)} selected={vf.__status} onChange={setF('__status')} /></span>{grip('status', 'Status')}</th>
                  <th>Expected (macro) vs. in matrix{grip('cmp', 'Expected column')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((x) => {
                  const on = picked.has(x.id)
                  const st = on ? x.status : 'skipped'
                  return (
                    <tr key={x.id} className={`${on ? 'selected-lite' : 'off'} st-${st}`}>
                      <td className="chk">
                        <Checkbox aria-label={`Tick row ${x.v + 1}`} checked={on} onClick={(e) => toggle(x.v, !on, e.shiftKey)} />
                      </td>
                      <td className="rn">{x.v + 1}</td>
                      {x.cells.slice(0, 2).map((c, k) => <td key={k}>{c}</td>)}
                      {lookups.map((lk) => {
                        const cur = overrides[x.id]?.[lk.name]
                        return (
                          <td key={lk.name} className="lk-td">
                            <Select className={`h-7 gap-1 px-2 text-xs ${cur != null ? 'on' : ''}`} value={cur ?? ''} aria-label={`${lk.label} for row ${x.v + 1}`}
                              onChange={(e) => onOverride([x.id], lk.name, e.target.value || null)}>
                              <option value="">matrix value</option>
                              {lk.options.map((o) => <option key={o.value} value={o.value}>{o.value}</option>)}
                            </Select>
                          </td>
                        )
                      })}
                      <td>{ready && on ? <Badge variant={x.status === 'ok' ? 'success' : x.status === 'wrong' ? 'destructive' : 'warning'}>{x.status === 'ok' ? 'match' : x.status === 'wrong' ? 'different' : 'blank'}</Badge> : <span className="muted small">{on ? '–' : 'skipped'}</span>}</td>
                      <td className="cmp" title={ready && on && (x.status === 'wrong' || x.status === 'missing') ? `expected: ${x.expected}\nin matrix: ${x.d ? x.d[1].join('') : '(blank)'}` : undefined}>
                        {ready && on && (x.status === 'wrong' || x.status === 'missing') && (
                          <>
                            <div><em>expected</em> {x.d ? <Marked parts={x.d[0]} /> : x.expected}</div>
                            <div><em>in matrix</em> {x.d ? <Marked parts={x.d[1]} /> : <i className="muted">(blank)</i>}</div>
                          </>
                        )}
                        {ready && on && x.status === 'ok' && <span className="muted">{x.expected}</span>}
                      </td>
                    </tr>
                  )
                })}
                {!shown.length && <tr className="none"><td colSpan={6 + lookups.length}>{items.length ? (vfCount ? 'No rows match the filters.' : 'No problems in the ticked rows.') : 'No rows on this tab.'}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
