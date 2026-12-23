import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ValueFilter from './ValueFilter.jsx'
import AppendMenu from './AppendMenu.jsx'
import CodeEditor from './CodeEditor.jsx'
import { detectLang } from '../lib/code.js'
import { LockOpenIcon, MagnifyingGlassIcon as Search, TrashIcon as Trash2, XMarkIcon as X } from '@heroicons/react/24/outline'
import { LockClosedIcon as LockSolid } from '@heroicons/react/24/solid'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ArrowUturnLeftIcon, EllipsisHorizontalIcon } from '@heroicons/react/24/outline'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const LIMIT = 200
const DEFAULT_W = 150
// default column width = enough to show the whole header name (text + left padding + the filter / pin icons on the right)
let _ctx
const headerW = (name) => {
  try {
    _ctx ??= document.createElement('canvas').getContext('2d')
    _ctx.font = `600 14px ${getComputedStyle(document.body).fontFamily}`
    return Math.ceil(_ctx.measureText(name).width + name.length * 0.3) + 24 + 24 + 52 + 10 // th padding + pr-6 + two header buttons / gaps + slack
  } catch { return name.length * 9 + 72 }
}
const MIN_W = 50

// spaces, hyphens and underscores in a query match each other ("see 1" finds "see-1" and "see_1")
const fuzzyRe = (query) => {
  const parts = query.trim().split(/[\s_-]+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return parts.length ? new RegExp(parts.join('[\\s_-]*'), 'i') : null
}
const markText = (text, re) => {
  if (!re || !text) return text
  const g = new RegExp(re.source, 'gi')
  const out = []
  let at = 0
  for (const m of text.matchAll(g)) {
    if (!m[0]) continue
    if (m.index > at) out.push(text.slice(at, m.index))
    out.push(<mark key={m.index} className="rounded-sm bg-[#fde047] px-0.5 text-[#1f2937] ring-1 ring-[#eab308]">{m[0]}</mark>)
    at = m.index + m[0].length
  }
  out.push(text.slice(at))
  return out
}

// circular countdown ring (2 s) with an optional icon in the middle
const CountdownRing = ({ size = 22, children }) => (
  <span className="relative inline-grid place-items-center" style={{ width: size, height: size }} aria-hidden>
    <svg className="absolute inset-0 -rotate-90" viewBox="0 0 24 24" width={size} height={size}>
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="2.5" />
      <circle className="ring-run" cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" pathLength="100" strokeDasharray="100" />
    </svg>
    {children}
  </span>
)

const TagPicks = ({ title, list, onPick }) => list.length === 0 ? null : (
  <div className="mt-2">
    <div className="mb-1 text-[11px] font-semibold text-muted-foreground">{title}</div>
    <div className="flex flex-wrap gap-1">{list.map((t) => <button type="button" key={t} className="tag-chip" style={tagStyle(t)} onClick={() => onPick(t)}>{t}</button>)}</div>
  </div>
)
// highlight tags (hovered or picked) inside a Version Name. If the matches would be cut off by the column width,
// the text is shortened to the matches with "…" between them, e.g. See-5…Meta…VERTEX_5_110
const tagMark = (val, tags, width) => {
  const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp([...tags].sort((x, y) => y.length - x.length).map(esc).join('|'), 'gi')
  const hits = [...val.matchAll(re)].filter((m) => m[0])
  if (!hits.length) return val
  const fit = Math.max(8, Math.floor((width - 24) / 7.6)) // roughly how many characters fit
  const last = hits[hits.length - 1]
  if (last.index + last[0].length <= fit) return markText(val, re)
  let out = '', at = 0
  for (const m of hits) {
    const gap = val.slice(at, m.index)
    out += gap.length <= 3 ? gap : '…'
    out += m[0]
    at = m.index + m[0].length
  }
  return markText(out, re)
}
// tags on one row: chips with ×, and a "+" that opens a small box to type a new tag or pick an existing one
// tags of one family get neighbouring colours: See-1, See-2, See-3 … share a hue and step along it.
// family = the first word (See, VERTEX, Do), or "size" for 1440x1800-style tags
const tagStyle = (t) => {
  const parts = String(t).split(/[\s_-]+/)
  const family = /^\d+x\d+$/i.test(t) ? 'size' : (parts.find((p) => /[A-Za-z]/.test(p)) ?? t).replace(/\d+/g, '').toLowerCase()
  let h = 7; for (const ch of family) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  const step = parseInt((String(t).match(/\d+/) ?? ['0'])[0], 10) % 6 // See-1 → +22°, See-2 → +44° …
  return { '--h': (h * 47 + step * 22) % 360 }
}
function TagCell({ tags, all, onChange, onHover }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const add = (t) => { t = t.trim(); if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) onChange([...tags, t]); setText('') }
  const match = (t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()) && (!text || t.toLowerCase().includes(text.toLowerCase()))
  const options = all.filter(match)
  return (
    <div className="tag-cell" onMouseDown={(e) => e.stopPropagation()}>
      {tags.map((t) => (
        <span key={t} className="tag-chip" style={tagStyle(t)} onMouseEnter={() => onHover?.(t)} onMouseLeave={() => onHover?.(null)}>
          {t}
          <Popover>
            <PopoverTrigger asChild><button type="button" aria-label={`Remove tag ${t}`}>×</button></PopoverTrigger>
            <PopoverContent align="start" className="w-56 p-3">
              <div className="text-sm">Are you sure you want to delete this tag?</div>
              <div className="mt-2 flex justify-end">
                <Button variant="destructive" size="sm" onClick={() => onChange(tags.filter((x) => x !== t))}>Delete</Button>
              </div>
            </PopoverContent>
          </Popover>
        </span>
      ))}
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setText('') }}>
        <PopoverTrigger asChild>
          <button type="button" className="tag-add" aria-label="Add tag" title="Add a tag to this row">{tags.length ? '+' : '+ Tag'}</button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-52 p-2">
          <Input autoFocus value={text} placeholder="Type a tag, press Enter" className="h-8 text-sm" aria-label="New tag"
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text) } }} />
          <TagPicks title="Your tags" list={options.slice(0, 12)} onPick={add} />
        </PopoverContent>
      </Popover>
    </div>
  )
}

// suggested tags in a modal: tick the ones you want, save them, each lands on every row that has that value
function SuggestDialog({ ideas, onSave }) {
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState(() => new Set())
  const toggle = (v) => setPick((c) => { const x = new Set(c); x.has(v) ? x.delete(v) : x.add(v); return x })
  const close = (o) => { setOpen(o); if (!o) setPick(new Set()) }
  const byName = [...ideas].sort((p, q) => p.value.localeCompare(q.value, undefined, { numeric: true, sensitivity: 'base' }))
  return (
    <>
      <Button variant="outline" size="sm" className="h-6 rounded-full px-2.5 text-xs" onClick={() => setOpen(true)} title="Tags suggested from the values in your data">Suggested tags ({ideas.length})</Button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Suggested tags</DialogTitle>
            <DialogDescription>Click the tags you want, then save. Each one is added to every row that contains it. Hover a tag to see how many rows.</DialogDescription>
          </DialogHeader>
          <div className="max-h-[55vh] space-y-4 overflow-auto py-1">
            {[['Words', byName.filter((x) => !/\d/.test(x.value))], ['Words with numbers', byName.filter((x) => /\d/.test(x.value) && !/^\d/.test(x.value))], ['Starting with a number', byName.filter((x) => /^\d/.test(x.value))]].map(([title, list]) => list.length > 0 && (
              <div key={title}>
                <div className="mb-1.5 text-xs font-semibold text-muted-foreground">{title}</div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((x) => (
                    <button type="button" key={x.value} aria-pressed={pick.has(x.value)} onClick={() => toggle(x.value)}
                      title={`${x.rowIds.length} ${x.rowIds.length === 1 ? 'row' : 'rows'}`} className={`tag-chip tag-toggle ${pick.has(x.value) ? 'on' : ''}`} style={tagStyle(x.value)}>
                      {pick.has(x.value) && <span aria-hidden>✓</span>}{x.value}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)}>Cancel</Button>
            <Button disabled={pick.size === 0} onClick={() => { onSave(ideas.filter((x) => pick.has(x.value))); close(false) }}>Save {pick.size || ''} {pick.size === 1 ? 'tag' : 'tags'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

// tag every ticked row in one go
function BulkTag({ count, all, onAdd, onClear }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const go = (t) => { onAdd(t); setText(''); setOpen(false) }
  const match = (t) => !text || t.toLowerCase().includes(text.toLowerCase())
  const options = all.filter(match)
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setText('') }}>
      <PopoverTrigger asChild><Button variant="outline" size="sm" className="h-6 rounded-full px-2.5 text-xs" title="Add one tag to all ticked rows">Create tag on selected ({count})</Button></PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-2">
        <Input autoFocus value={text} placeholder={`Tag ${count} rows — type, press Enter`} className="h-8 text-sm" aria-label="Tag for selected rows"
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(text) } }} />
        <TagPicks title="Your tags" list={options.slice(0, 12)} onPick={go} />
        <button type="button" className="mt-2 text-xs text-muted-foreground underline hover:text-foreground" onClick={() => { onClear(); setOpen(false) }}>Clear tags from selected</button>
      </PopoverContent>
    </Popover>
  )
}

export default function PreviewTable({ sheet, rows, ids, generated, deletedCount, onDelete, onRestore, widths = {}, onWidth, frozen = [], onFreeze, appends = [], onAppend, onRemoveAppend, edited = {}, onEdit, onResetEdits, localeName = '', localCols = [], flags = {}, tags = {}, onTags, footSlot, ownEdits, inheritedDeleted = 0 }) {
  const w = (name) => widths[name] ?? Math.min(480, Math.max(DEFAULT_W, headerW(name)))
  const [sel, setSel] = useState(() => new Set())
  const last = useRef(null)
  // drop selections that no longer exist (row deleted, mapping changed) or belong to another sheet
  useEffect(() => { setSel(new Set()); last.current = null }, [sheet.name])
  const [q, setQ] = useState('')
  const [colFilter, setColFilter] = useState({})
  const [hideEmpty, setHideEmpty] = useState(true)
  const [valFilter, setValFilter] = useState({}) // { column: Set of allowed values }
  const [tagQ, setTagQ] = useState('')
  const [hoverTag, setHoverTag] = useState(null) // hovering a tag highlights the same text in the Version Name column
  // the per-row Tags column is optional: tags work as filters in the bar above the table, and "Tag selected" tags many rows at once
  const [tagCol, setTagColState] = useState(() => { try { return localStorage.getItem('feed-automation-tag-col') === '1' } catch { return false } })
  const setTagCol = (v) => { setTagColState(v); try { localStorage.setItem('feed-automation-tag-col', v ? '1' : '0') } catch { /* private mode */ } }
  const [tagSel, setTagSel] = useState(() => new Set()) // tags toggled on in the quick-filter bar
  const markTags = new Set([...tagSel, ...(hoverTag ? [hoverTag] : [])]) // these get highlighted in the Version Name column
  useEffect(() => { setQ(''); setColFilter({}); setValFilter({}); setTagQ(''); setTagSel(new Set()) }, [sheet.name])
  const allTags = [...new Set(Object.values(tags).flat())].sort((a, b) => a.localeCompare(b))
  const tagRe = fuzzyRe(tagQ)
  // auto-suggest: values of columns that repeat a lot (platform, size, phase…) make handy tags
  const suggestCols = useMemo(() => sheet.columns.map((c, k) => {
    const vals = new Set(rows.map((r) => r[k]).filter((v) => v != null && String(v).trim() !== ''))
    return vals.size >= 2 && vals.size <= 12 && [...vals].every((v) => String(v).length <= 28) ? k : -1
  }).filter((k) => k >= 0), [rows, sheet])
  // suggested tags for the bar: each repeating value, with the rows that contain it
  const suggestions = useMemo(() => {
    const byVal = new Map()
    const add = (v, id) => { if (!byVal.has(v)) byVal.set(v, new Set()); byVal.get(v).add(id) }
    const starts = new Set() // runs that open the name (Do-1, See-2) are listed first
    const nameCol = sheet.columns.findIndex((c) => c.name === 'Version Name')
    rows.forEach((r, p) => {
      for (const k of suggestCols) { const v = String(r[k] ?? '').trim(); if (v && !/^[\d.,\s]+$/.test(v)) add(v, ids[p]) } // bare numbers (1, 2, 3…) are not useful tags
      // words inside the Version Name (See-1-Meta_Defender_L663_27MY… → Meta, 27MY, …)
      if (nameCol >= 0) {
        const name = String(r[nameCol] ?? '')
        for (const w of new Set(name.split(/[\s_-]+/))) if (w.length >= 2 && !/^\d+$/.test(w)) add(w, ids[p])
        // the first two parts of the name, spelled as in the name: Do-1, See-2 (pairs from the middle, like 1-Meta, are not useful)
        const parts = name.split(/([\s_-]+)/) // words at even positions, separators at odd
        for (let n = 2; n <= 2; n++) for (let k = 0; k + 2 * (n - 1) < parts.length; k += 2) {
          const run = parts.slice(k, k + 2 * n - 1).join('')
          if (parts.slice(k, k + 2 * n - 1).every((x, j) => j % 2 || x) && k === 0 && /[A-Za-z]/.test(run)) { add(run, ids[p]); starts.add(run) }
        }
        // a word followed by its numbers, e.g. VERTEX_1, VERTEX_1_90
        for (let k = 0; k < parts.length; k += 2) {
          if (!/[A-Za-z]/.test(parts[k]) || !parts[k]) continue
          for (let n = 1; n <= 2; n++) {
            const nums = parts.slice(k + 2, k + 2 + 2 * n).filter((_, j) => j % 2 === 0)
            if (nums.length === n && nums.every((x) => /^\d+$/.test(x))) { const run = parts.slice(k, k + 1 + 2 * n).join(''); add(run, ids[p]); starts.add(run) }
          }
        }
      }
    })
    // same word in different case counts once; keep the first spelling
    const seen = new Set()
    const isRun = (v) => /[\s_-]/.test(v)
    const sets = [...byVal].map(([value, set]) => ({ value, rowIds: [...set] }))
    // a run is only worth suggesting if it picks out something its single words do not (and not a one-off)
    const singles = new Map(sets.filter((x) => !isRun(x.value)).map((x) => [x.rowIds.join(), x.value]))
    return sets
      .filter((x) => x.rowIds.length < rows.length && !seen.has(x.value.toLowerCase()) && (!isRun(x.value) || (x.rowIds.length >= 2 && (starts.has(x.value) || !singles.has(x.rowIds.join())))))
      .filter((x) => { seen.add(x.value.toLowerCase()); return true })
      .sort((a, b) => (isRun(a.value) ? (starts.has(a.value) ? 1 : 2) : 0) - (isRun(b.value) ? (starts.has(b.value) ? 1 : 2) : 0))
      .slice(0, 100)
  }, [rows, ids, suggestCols, sheet])
  // several suggestions can land on the same row, so build each row's full list first and write it once
  const saveSuggestions = (list) => {
    const next = new Map()
    for (const x of list) for (const id of x.rowIds) { const cur = next.get(id) ?? tags[id] ?? []; if (!cur.includes(x.value)) next.set(id, [...cur, x.value]) }
    next.forEach((tagList, id) => onTags?.(id, tagList))
  }
  const ideas = suggestions.filter((x) => !allTags.some((t) => t.toLowerCase() === x.value.toLowerCase()))
  const distinctOf = (k) => { const m = new Map(); for (const r of rows) m.set(r[k] ?? '', (m.get(r[k] ?? '') ?? 0) + 1); return m }

  // `view` = positions (into rows/ids) that pass the search + column filters
  const needle = fuzzyRe(q)
  const active = Object.entries(colFilter).filter(([, v]) => v.trim())
  const activeRe = active.map(([name, v]) => [name, fuzzyRe(v)]).filter(([, re]) => re)
  const colRe = Object.fromEntries(activeRe)
  const cellRe = (name) => { const a = needle, b = colRe[name]; return a && b ? new RegExp(`(?:${a.source})|(?:${b.source})`, 'i') : a || b || null }
  const colIndex = Object.fromEntries(sheet.columns.map((c, k) => [c.name, k]))
  const valActive = Object.entries(valFilter)
  const view = rows.reduce((acc, r, i) => {
    if (tagRe && !(tags[ids[i]] ?? []).some((t) => tagRe.test(t))) return acc
    if (tagSel.size && ![...tagSel].every((t) => (tags[ids[i]] ?? []).includes(t))) return acc
    if (needle && !r.some((v) => needle.test(v))) return acc
    if (valActive.some(([name, set]) => !set.has(r[colIndex[name]] ?? ''))) return acc
    if (activeRe.some(([name, re]) => !re.test(r[colIndex[name]] ?? ''))) return acc
    acc.push(i)
    return acc
  }, [])
  const filtering = view.length !== rows.length

  // "unique version": rows sharing a Version Name (all sizes of one version) count as one
  const keyCol = sheet.columns.findIndex((c) => c.name === 'Version Name')
  const hasKey = keyCol >= 0
  const [listOpen, setListOpen] = useState(false)
  const [hoverSize, setHoverSize] = useState(null)
  const [uvQuery, setUvQuery] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const [appendOpen, setAppendOpen] = useState(false)
  const [density, setDensityState] = useState(() => { try { return localStorage.getItem('feed-automation-density') || 'list' } catch { return 'list' } })
  const setDensity = (v) => { setDensityState(v); try { localStorage.setItem('feed-automation-density', v) } catch { /* private mode */ } }
  const uvList = useRef(null)
  const tplCol = sheet.columns.findIndex((c) => c.name === 'Template')
  useEffect(() => { setListOpen(false) }, [sheet.name])
  useEffect(() => { if (!listOpen) setUvQuery('') }, [listOpen])
  useEffect(() => { uvList.current?.querySelector('mark')?.scrollIntoView({ block: 'nearest' }) }, [uvQuery])
  useEffect(() => {
    if (!listOpen) return
    const onKey = (e) => e.key === 'Escape' && setListOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [listOpen])
  const uniqueTotal = hasKey ? new Set(rows.map((r) => r[keyCol])).size : 0
  const groups = new Map()
  for (const i of view) {
    const k = hasKey ? rows[i][keyCol] : String(i)
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(i)
  }
  const sizeList = tplCol >= 0 ? [...new Set([...groups.values()].flatMap((m) => m.map((i) => rows[i][tplCol])))] : []
  const uvRe = fuzzyRe(uvQuery)
  const hl = (text) => markText(text, uvRe)
  // each size gets its own soft tint (golden-angle hues) shown while hovering
  const sizeStyle = (z) => {
    if (hoverSize !== z) return undefined
    const h = (sizeList.indexOf(z) * 137.5) % 360
    return { background: `hsl(${h} 80% 55% / 0.22)`, borderColor: `hsl(${h} 70% 50% / 0.65)` }
  }
  // what the table lists: one entry per row
  const shown = view.map((i) => [i]).map((m) => ({ pos: m[0], members: m.map((i) => ids[i]) }))
  const live = new Set(ids)
  const viewIds = shown.map((x) => ids[x.pos])
  // only rows that are currently visible count as selected, so hidden rows are never deleted by accident
  const picked = viewIds.filter((id) => sel.has(id))
  const allOn = viewIds.length > 0 && picked.length === viewIds.length
  const toggle = (v, on, shift) => {
    const next = new Set(sel)
    const range = shift && last.current != null ? [Math.min(last.current, v), Math.max(last.current, v)] : [v, v]
    for (let k = range[0]; k <= range[1]; k++) (on ? next.add(viewIds[k]) : next.delete(viewIds[k]))
    last.current = v
    setSel(next)
  }
  // ── drag to select: press on a row and drag across others (auto-scrolls near the edges) ──
  const wrapRef = useRef(null)
  const drag = useRef(null) // { anchor, base:Set, add:boolean }
  const latest = useRef({})
  latest.current = { viewIds, sel }
  const [dragging, setDragging] = useState(false)
  const applyRange = (a, b) => {
    const { anchor, base, add } = drag.current
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)]
    const next = new Set(base)
    for (let k = lo; k <= hi; k++) (add ? next.add(latest.current.viewIds[k]) : next.delete(latest.current.viewIds[k]))
    last.current = b
    setSel(next)
    return anchor
  }
  const startDrag = (e, v) => {
    if (e.button !== 0 || e.target.closest('input, button')) return
    document.activeElement?.classList?.contains('cell-edit') && document.activeElement.blur() // preventDefault below would otherwise keep the edit box focused
    e.preventDefault() // no text selection while dragging
    const id = latest.current.viewIds[v]
    drag.current = { anchor: v, base: new Set(latest.current.sel), add: !latest.current.sel.has(id), x: e.clientX, y: e.clientY }
    applyRange(v, v)
    setDragging(true)
  }
  useEffect(() => {
    if (!dragging) return
    const move = (e) => { drag.current.x = e.clientX; drag.current.y = e.clientY }
    const stop = () => { drag.current = null; setDragging(false) }
    const tick = setInterval(() => {
      const d = drag.current
      const wrap = wrapRef.current
      if (!d || !wrap) return
      const r = wrap.getBoundingClientRect()
      const edge = 40
      if (d.y > r.bottom - edge) wrap.scrollTop += Math.min(30, (d.y - (r.bottom - edge)) / 2 + 4)
      else if (d.y < r.top + edge + 70) wrap.scrollTop -= Math.min(30, (r.top + edge + 70 - d.y) / 2 + 4) // 70 ≈ sticky header + filter row
      const y = Math.min(Math.max(d.y, r.top + 72), r.bottom - 2)
      const row = document.elementFromPoint(Math.min(Math.max(d.x, r.left + 2), r.right - 2), y)?.closest('tr[data-v]')
      if (row) applyRange(d.anchor, Number(row.dataset.v))
    }, 30)
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
    return () => { clearInterval(tick); window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', stop) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragging])

  // ── double-click a cell to edit it ──
  const [confirmReset, setConfirmReset] = useState(false)
  const [editing, setEditing] = useState(null) // { id, col, value }
  useEffect(() => { setEditing(null) }, [sheet.name])
  const [codeEdit, setCodeEdit] = useState(null) // { id, col, lang, value } — CSS / JSON cells open the code-editor modal
  useEffect(() => { setCodeEdit(null) }, [sheet.name])
  const flagCount = Object.values(flags).reduce((n, o) => n + Object.keys(o).length, 0)
  const editCount = ownEdits ?? Object.values(edited).reduce((n, o) => n + Object.keys(o).length, 0) // in a localization only its own edits can be reset
  const save = (id, col, value, current) => {
    const original = edited[id]?.[col] ?? current
    onEdit(id, col, value === original ? null : value) // typing the original back removes the edit
  }
  const commit = (current) => {
    if (!editing) return
    save(editing.id, editing.col, editing.value, current)
    setEditing(null)
  }
  const membersOf = (repIds) => shown.filter((x) => repIds.includes(ids[x.pos])).flatMap((x) => x.members)
  // delete = 2 s grace period shown inside the delete button itself; Undo cancels, otherwise the rows are removed
  const [pending, setPending] = useState(null) // { repIds, list, kind }
  const pendingRef = useRef(null)
  const timerRef = useRef(null)
  const commitPending = () => {
    const p = pendingRef.current
    if (!p) return
    clearTimeout(timerRef.current)
    pendingRef.current = null
    setPending(null)
    onDelete(p.list)
    setSel((s0) => new Set([...s0].filter((id) => !p.list.includes(id))))
  }
  const del = (repIds, kind) => {
    commitPending() // a second delete finalizes the first one right away
    const p = { repIds, list: membersOf(repIds), kind }
    pendingRef.current = p
    setPending(p)
    timerRef.current = setTimeout(commitPending, 2000)
  }
  const undoDelete = () => { clearTimeout(timerRef.current); pendingRef.current = null; setPending(null) }
  useEffect(() => () => commitPending(), []) // leaving the tab never drops a delete
  // frozen columns are moved to the front and pinned to the left edge
  const emptyCols = new Set(sheet.columns.filter((c, k) => !rows.some((r) => (r[k] ?? '') !== '')).map((c) => c.name))
  const hidden = (c) => hideEmpty && emptyCols.has(c.name) && !frozen.includes(c.name)
  const order = [
    ...sheet.columns.map((c, k) => ({ c, k })).filter(({ c }) => frozen.includes(c.name)),
    ...sheet.columns.map((c, k) => ({ c, k })).filter(({ c }) => !frozen.includes(c.name) && !hidden(c)),
  ]
  const nFrozen = order.filter(({ c }) => frozen.includes(c.name)).length
  const leftOf = {}
  let acc = 36 + 44
  for (const { c } of order.slice(0, nFrozen)) { leftOf[c.name] = acc; acc += w(c.name) }
  const stick = (name) => (name in leftOf ? { left: leftOf[name] } : undefined)
  const lastFrozen = nFrozen ? order[nFrozen - 1].c.name : null
  const total = 36 + 44 + 44 + (tagCol ? 190 : 0) + order.reduce((n, { c }) => n + w(c.name), 0)
  const startResize = (e, name) => {
    e.preventDefault()
    const startX = e.clientX
    const startW = w(name)
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const move = (ev) => onWidth(name, Math.max(MIN_W, Math.round(startW + ev.clientX - startX)))
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up) }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
  }
  return (
    <div className="preview">
      <div className="sheet-bar preview-bar">
        <div>
          <div className="relative mr-3 inline-block align-middle">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input type="text" className="h-8 w-[330px] pl-8 pr-8" value={q} placeholder="Search all columns" aria-label="Search all columns" onChange={(e) => setQ(e.target.value)} />
            {q && <Button variant="ghost" size="icon-sm" className="absolute right-0.5 top-1/2 size-6 -translate-y-1/2" aria-label="Clear search" onClick={() => setQ('')}><X /></Button>}
          </div>
        </div>
        <div className="header-actions">
          {shown.length > LIMIT && <span className="muted">Showing first {LIMIT}</span>}
          {(q || tagQ || tagSel.size > 0 || active.length > 0 || valActive.length > 0) && (
            <Button variant="outline" size="sm" onClick={() => { setQ(''); setColFilter({}); setValFilter({}); setTagQ(''); setTagSel(new Set()) }}>Reset filters</Button>
          )}
          {deletedCount - inheritedDeleted > 0 && <Button variant="outline" size="sm" onClick={onRestore}>Restore deleted</Button>}
        </div>
      </div>
      {(
        <div className="tag-bar" aria-label="Quick tag filter">
          {(allTags.length > 0 || ideas.length > 0) && <span className="text-xs font-semibold text-muted-foreground">Tags</span>}
          {allTags.map((t) => {
            const on = tagSel.has(t)
            const withTag = Object.keys(tags).filter((id) => tags[id].includes(t))
            return (
              <span key={t} className="tag-pickwrap">
                <button type="button" className={`tag-chip tag-pick ${on ? 'on' : ''}`} style={tagStyle(t)} aria-pressed={on}
                  onMouseEnter={() => setHoverTag(t)} onMouseLeave={() => setHoverTag(null)} onFocus={() => setHoverTag(t)} onBlur={() => setHoverTag(null)}
                  title={on ? 'Click to stop filtering by this tag' : 'Show only rows with this tag (pick several to see rows that have all of them)'}
                  onClick={() => setTagSel((c) => { const x = new Set(c); x.has(t) ? x.delete(t) : x.add(t); return x })}>
                  {t}
                </button>
                <Popover>
                  <PopoverTrigger asChild><button type="button" className="tag-x" aria-label={`Delete tag ${t}`} title={`Delete “${t}” from all rows`}>×</button></PopoverTrigger>
                  <PopoverContent align="start" className="w-60 p-3">
                    <div className="text-sm">Are you sure you want to delete the tag <b>{t}</b>? It will be removed from {withTag.length} {withTag.length === 1 ? 'row' : 'rows'}.</div>
                    <div className="mt-2 flex justify-end">
                      <Button variant="destructive" size="sm" onClick={() => { withTag.forEach((id) => onTags?.(id, tags[id].filter((x) => x !== t))); setTagSel((c) => { const x = new Set(c); x.delete(t); return x }) }}>Delete tag</Button>
                    </div>
                  </PopoverContent>
                </Popover>
              </span>
            )
          })}
          {(tagSel.size > 0 || tagQ) && (
            <button type="button" className="tag-clear" onClick={() => { setTagSel(new Set()); setTagQ('') }} title="Stop filtering by tags and show all rows again">Clear tag filter</button>
          )}
          {ideas.length > 0 && <><span className="tag-bar-sep" /><SuggestDialog ideas={ideas} onSave={saveSuggestions} /></>}
          <span className="ml-auto flex items-center gap-4">
          {picked.length > 0 && (<div className="sel-group" aria-label="Actions for ticked rows">
            <BulkTag count={picked.length} all={allTags}
            onAdd={(t) => { t = t.trim(); if (t) picked.forEach((id) => { const cur = tags[id] ?? []; if (!cur.some((x) => x.toLowerCase() === t.toLowerCase())) onTags?.(id, [...cur, t]) }) }}
            onClear={() => picked.forEach((id) => onTags?.(id, []))} />
              <Button variant="outline" size="sm" className="h-6 rounded-full px-2.5 text-xs" onClick={() => setSel(new Set())}>Clear selection</Button>
              {pending?.kind === 'sel' ? (
                <Button variant="destructive" size="sm" className="h-6 rounded-full px-2.5 text-xs" onClick={undoDelete} title="Undo the delete">
                  <CountdownRing key={pending.list.join()} size={14} />
                  Undo delete ({pending.list.length})
                </Button>
              ) : (
                <Button variant="destructive" size="sm" className="h-6 rounded-full px-2.5 text-xs" onClick={() => del(picked, 'sel')}>
                  Delete selected ({picked.length})
                </Button>
              )}
          </div>)}
          <div className="relative">
            <Popover open={moreOpen} onOpenChange={setMoreOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="icon-sm" className="h-6 w-6 rounded-full" aria-label="More actions" title="More: Append / Override, Reset edits, empty columns, row density">
                  <EllipsisHorizontalIcon className="size-4" />
                  {(appends.length > 0 || editCount > 0 || (emptyCols.size > 0 && !hideEmpty) || density !== 'list') && <span className="absolute -right-1 -top-1 size-2 rounded-full bg-[var(--blue)]" />}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="grid w-64 gap-0.5 p-1" onCloseAutoFocus={(e) => e.preventDefault()}>
                <Button variant="ghost" size="sm" className="justify-between font-normal" onClick={() => { setMoreOpen(false); setTimeout(() => setAppendOpen(true), 60) }} title="Append text to, or overwrite, a column on the filtered or ticked rows">
                  Append / Override…{appends.length > 0 && <Badge variant="count">{appends.length}</Badge>}
                </Button>
                <Button variant="ghost" size="sm" className="justify-between font-normal" disabled={editCount === 0} onClick={() => { setMoreOpen(false); setConfirmReset(true) }} title="Undo all manual cell edits on this tab">
                  Reset edits{editCount > 0 && <Badge variant="count">{editCount}</Badge>}
                </Button>
                <Button variant="ghost" size="sm" className="justify-between font-normal" disabled={emptyCols.size === 0} onClick={() => setHideEmpty((h) => !h)} title={emptyCols.size ? 'Columns that have no values' : 'This sheet has no empty columns'}>
                  {hideEmpty ? 'Show empty columns' : 'Hide empty columns'}<Badge variant="count">{emptyCols.size}</Badge>
                </Button>
                <div className="my-1 h-px bg-border" />
                <Button variant="ghost" size="sm" className="justify-between font-normal" onClick={() => setTagCol(!tagCol)} title="Show or hide the per-row Tags column (tags still work as filters above the table)">
                  {tagCol ? 'Hide Tags column' : 'Show Tags column'}
                </Button>
                <div className="my-1 h-px bg-border" />
                <div className="px-2.5 pb-1 pt-0.5 text-xs font-semibold text-muted-foreground">Row density</div>
                <ToggleGroup type="single" size="sm" className="mx-1 mb-1 w-auto" aria-label="Row density" value={density} onValueChange={(v) => v && setDensity(v)}>
                  <ToggleGroupItem value="compact" className="flex-1" title="Compact rows">Compact</ToggleGroupItem>
                  <ToggleGroupItem value="default" className="flex-1" title="Default rows">Default</ToggleGroupItem>
                  <ToggleGroupItem value="list" className="flex-1" title="List view: roomy rows separated by thin lines">List</ToggleGroupItem>
                </ToggleGroup>
              </PopoverContent>
            </Popover>
            <AppendMenu open={appendOpen} onOpenChange={setAppendOpen} columns={sheet.columns} ops={appends} onApply={onAppend} onRemove={onRemoveAppend}
            filtered={{ count: view.length, ids: view.map((i) => ids[i]), isFiltered: filtering }}
            selected={{ count: membersOf(picked).length, ids: membersOf(picked) }}
            example={(col) => { const k = colIndex[col]; const r = rows[view[0]]; return r && k != null ? r[k] : null }} />
          </div>
          </span>
        </div>
      )}
      <div className={`table-wrap density-${density} ${dragging ? 'dragging' : ''}`} ref={wrapRef}>
        <table style={{ width: total }}>
          <colgroup>
            <col style={{ width: 36 }} />
            <col style={{ width: 44 }} />
            {order.map(({ c }) => <col key={c.name} style={{ width: w(c.name) }} />)}
            {tagCol && <col style={{ width: 190 }} />}
            <col style={{ width: 44 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="chk frz" style={{ left: 0 }}>
                <Checkbox aria-label="Select all rows" checked={allOn ? true : picked.length > 0 ? 'indeterminate' : false}
                  onCheckedChange={() => setSel(!allOn ? new Set([...sel, ...viewIds]) : new Set([...sel].filter((id) => !viewIds.includes(id))))} />
              </th>
              <th className="rn frz" style={{ left: 36 }}>#</th>
              {order.map(({ c }) => (
                <th key={c.name} title={c.name} style={stick(c.name)} className={`${c.name in leftOf ? 'frz' : ''} ${c.name === lastFrozen ? 'edge' : ''} ${localCols.includes(c.name) ? 'loc-col' : ''}`}>
                  <div className="flex items-center gap-1 pr-6">
                    <span className="th-text min-w-0 flex-1 truncate">{c.name}{localCols.includes(c.name) && <i className="loc-tag" title={`Read from the ${localeName} matrix`}>{localeName.slice(0, 5)}</i>}</span>
                  <ValueFilter label={c.name} values={distinctOf(colIndex[c.name])} selected={valFilter[c.name]}
                    onChange={(set) => setValFilter((f) => { const n = { ...f }; if (set) n[c.name] = set; else delete n[c.name]; return n })} />
                  </div>
                  <Button variant="ghost" size="icon-sm" className={`pin size-[22px] ${c.name in leftOf ? 'text-primary' : 'text-muted-foreground'}`} title={c.name in leftOf ? 'Unfreeze this and the columns after it' : 'Freeze this and every column before it'}
                    aria-label={`${c.name in leftOf ? 'Unfreeze' : 'Freeze'} ${c.name}`} onClick={() => onFreeze(c.name)}>
                    {c.name in leftOf ? <LockSolid className="size-3.5" /> : <LockOpenIcon className="size-3.5" />}
                  </Button>
                  <span className="resizer" role="separator" aria-label={`Resize ${c.name}`} title="Drag to resize · double-click to reset"
                    onPointerDown={(e) => startResize(e, c.name)} onDoubleClick={() => onWidth(c.name, null)} />
                </th>
              ))}
              {tagCol && <th className="tags-col">Tags</th>}
              <th className="act" />
            </tr>
            <tr className="filter-row">
              <th className="chk frz" style={{ left: 0 }} /><th className="rn frz" style={{ left: 36 }} />
              {order.map(({ c }) => (
                <th key={c.name} style={stick(c.name)} className={`${c.name in leftOf ? 'frz' : ''} ${c.name === lastFrozen ? 'edge' : ''}`}>
                  <Input type="text" value={colFilter[c.name] ?? ''} placeholder="Filter" aria-label={`Filter ${c.name}`}
                    className={`h-7 px-2 text-xs ${colFilter[c.name] ? 'on' : ''}`} onChange={(e) => setColFilter((f) => ({ ...f, [c.name]: e.target.value }))} />
                </th>
              ))}
              {tagCol && <th className="tags-col">
                <Input type="text" value={tagQ} placeholder="Filter" aria-label="Filter tags" list="tag-options" className={`h-7 px-2 text-xs ${tagQ ? 'on' : ''}`} onChange={(e) => setTagQ(e.target.value)} />
                <datalist id="tag-options">{allTags.map((t) => <option key={t} value={t} />)}</datalist>
              </th>}
              <th className="act" />
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, LIMIT).map((x, v) => {
              const i = x.pos
              return (
                <tr key={ids[i]} data-v={v} className={(sel.has(ids[i]) ? 'selected ' : '') + (pending && x.members.some((m) => pending.list.includes(m)) ? 'pending-del' : '')} onMouseDown={(e) => startDrag(e, v)}>
                  <td className="chk frz" style={{ left: 0 }}>
                    <Checkbox aria-label={`Select row ${i + 1}`} checked={sel.has(ids[i])}
                      onClick={(e) => toggle(v, !sel.has(ids[i]), e.shiftKey)} />
                  </td>
                  <td className="rn frz" style={{ left: 36 }}>{i + 1}</td>
                  {order.map(({ c, k }) => { const val = rows[i][k]; return (
                    <td key={c.name} style={stick(c.name)}
                      title={edited[ids[i]]?.[c.name] !== undefined ? `Edited (was “${edited[ids[i]][c.name]}”) · double-click to change` : flags[ids[i]]?.[c.name] ? `${flags[ids[i]][c.name] === 'blank' ? 'Blank' : 'Same as EN'} — looks untranslated\n${val}` : `${val}\n(double-click to edit)`}
                      className={`${c.name in leftOf ? 'frz' : ''} ${c.name === lastFrozen ? 'edge' : ''} ${edited[ids[i]]?.[c.name] !== undefined ? 'edited' : ''} ${flags[ids[i]]?.[c.name] ? 'untr' : ''}`}
                      onDoubleClick={() => { const lang = detectLang(val, c.name); if (lang) setCodeEdit({ id: ids[i], col: c.name, lang, value: val }); else setEditing({ id: ids[i], col: c.name, value: val }) }}>
                      {editing && editing.id === ids[i] && editing.col === c.name ? (
                        <input className="cell-edit" autoFocus value={editing.value}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                          onBlur={() => commit(val)}
                          onKeyDown={(e) => { if (e.key === 'Enter') commit(val); else if (e.key === 'Escape') setEditing(null) }} />
                      ) : detectLang(val, c.name) ? <><span className="css-tag" title="Contains code · double-click to open the code editor">{detectLang(val, c.name).toUpperCase()}</span><code className="css-inline">{val}</code></> : (c.name === 'Version Name' && markTags.size ? tagMark(val, markTags, w(c.name)) : markText(val, cellRe(c.name)))}
                    </td>
                  ) })}
                  {tagCol && <td className="tags-col"><TagCell tags={tags[ids[i]] ?? []} all={allTags} onChange={(list) => onTags?.(ids[i], list)} onHover={setHoverTag} /></td>}
                  <td className="act">
                    {pending?.kind === 'row' && pending.repIds[0] === ids[i] ? (
                      <Button variant="ghost" size="icon-sm" className="del bg-destructive text-white hover:bg-destructive/90 hover:text-white" title="Undo the delete" aria-label={`Undo delete row ${i + 1}`} onClick={undoDelete}>
                        <CountdownRing key={ids[i]} size={24}><ArrowUturnLeftIcon className="size-3" /></CountdownRing>
                      </Button>
                    ) : (
                    <Button variant="ghost" size="icon-sm" className="del hover:bg-err-bg hover:text-err" title={x.members.length > 1 ? `Delete this version (${x.members.length} rows)` : 'Delete this row from the export'}
                      aria-label={`Delete row ${i + 1}`} onClick={() => del([ids[i]], 'row')}>
                      <Trash2 />
                    </Button>
                    )}
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && (
              <tr className="none"><td colSpan={order.length + (tagCol ? 4 : 3)}>{rows.length ? 'No rows match the current search / filters.' : 'No rows.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {footSlot && createPortal(<div className="preview-foot">
          <strong>{sheet.name}</strong>{' '}
          <span className="muted">
            {filtering ? `${view.length} of ${rows.length} rows` : `${rows.length} rows`}
            {hasKey && ' · '}
            {hasKey && (
              <Button variant="ghost" size="xs" className="h-auto rounded-full bg-ok-bg px-2.5 py-0.5 text-[13px] font-semibold text-ok hover:bg-ok-bg hover:text-ok hover:brightness-95" title="List the unique versions" onClick={() => setListOpen(true)}>
                {filtering ? groups.size : uniqueTotal} unique {(filtering ? groups.size : uniqueTotal) === 1 ? 'version' : 'versions'}
              </Button>
            )}
          </span>
          {!generated && <span className="note">Unchanged from the feed template.</span>}
          {deletedCount > 0 && <span className="note" title={inheritedDeleted ? 'Rows deleted on EN stay deleted here (turn off “Inherit from EN” in the localization settings to change that)' : undefined}>{deletedCount} deleted from the export{inheritedDeleted > 0 && ` (${inheritedDeleted} from EN)`}</span>}
          {flagCount > 0 && <span className="note untr-note" title="Localized cells that are blank or identical to EN">{flagCount} untranslated</span>}
      </div>, footSlot)}
      {codeEdit && (
        <CodeEditor lang={codeEdit.lang} column={codeEdit.col} value={codeEdit.value}
          onCancel={() => setCodeEdit(null)}
          onSave={(v) => { save(codeEdit.id, codeEdit.col, v, codeEdit.value); setCodeEdit(null) }} />
      )}
      <Dialog open={confirmReset} onOpenChange={setConfirmReset}>
        <DialogContent className="sm:max-w-[420px]" showClose={false}>
          <DialogHeader>
            <DialogTitle>Reset all edits on “{sheet.name}”?</DialogTitle>
            <DialogDescription>
              {editCount} manually edited {editCount === 1 ? 'cell' : 'cells'} will go back to the value from the matrix. Appends and overrides are not affected. This can’t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" autoFocus onClick={() => setConfirmReset(false)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { setConfirmReset(false); onResetEdits() }}>Reset {editCount} {editCount === 1 ? 'edit' : 'edits'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={listOpen} onOpenChange={setListOpen}>
        <DialogContent className="max-h-[80vh] w-fit min-w-[28rem] gap-3 sm:max-w-[min(1500px,calc(100vw-2rem))]" aria-describedby="uv-desc">
          <DialogHeader>
            <DialogTitle>Unique versions</DialogTitle>
            <DialogDescription id="uv-desc">{groups.size} {groups.size === 1 ? 'version' : 'versions'} · {view.length} rows{filtering ? ' (filtered)' : ''} · click one to filter the table</DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <Input type="text" className="h-11 pl-9 text-[15px]" value={uvQuery} placeholder="Search versions (matches are highlighted)" aria-label="Search unique versions" onChange={(e) => setUvQuery(e.target.value)} />
          </div>
          {tplCol >= 0 && (() => {
            const sizes = sizeList
            return (
              <div className="flex flex-wrap items-center gap-1" onMouseLeave={() => setHoverSize(null)}>
                <span className="mr-1 text-xs font-semibold text-muted-foreground">Sizes</span>
                {sizes.map((z) => <Badge key={z} variant="outline" onMouseEnter={() => setHoverSize(z)} style={sizeStyle(z)} className="cursor-default font-normal transition-colors">{z}</Badge>)}
              </div>
            )
          })()}
          <ol ref={uvList} className="m-0 grid min-h-0 list-none grid-cols-[max-content_max-content_max-content_max-content] content-start gap-x-4 gap-y-0.5 overflow-auto p-0">
            {[...groups.entries()].map(([name, members]) => (
              <li key={name} className="contents">
                <Button variant="ghost" className="col-span-2 grid h-auto w-full [grid-template-columns:subgrid] items-center justify-start gap-x-4 px-3 py-2 text-left font-normal"
                  onClick={() => { setColFilter((f) => ({ ...f, 'Version Name': name })); setListOpen(false) }}>
                  <span className="min-w-0 break-words font-semibold whitespace-normal">{name ? hl(name) : '(blank)'}</span>
                  <span className="flex shrink-0 flex-wrap items-center justify-start gap-1">
                    {tplCol >= 0 && members.map((i) => <Badge key={i} variant="outline" onMouseEnter={() => setHoverSize(rows[i][tplCol])} onMouseLeave={() => setHoverSize(null)} style={sizeStyle(rows[i][tplCol])} className="font-normal transition-colors">{rows[i][tplCol]}</Badge>)}
                    <Badge variant="secondary">×{members.length}</Badge>
                  </span>
                </Button>
              </li>
            ))}
          </ol>
        </DialogContent>
      </Dialog>
    </div>
  )
}
