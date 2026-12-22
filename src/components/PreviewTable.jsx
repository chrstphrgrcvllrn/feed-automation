import { useEffect, useRef, useState } from 'react'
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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const LIMIT = 200
const DEFAULT_W = 160
const MIN_W = 50

export default function PreviewTable({ sheet, rows, ids, generated, deletedCount, onDelete, onRestore, widths = {}, onWidth, frozen = [], onFreeze, appends = [], onAppend, onRemoveAppend, edited = {}, onEdit, onResetEdits, localeName = '', localCols = [], flags = {}, ownEdits, inheritedDeleted = 0 }) {
  const w = (name) => widths[name] ?? DEFAULT_W
  const [sel, setSel] = useState(() => new Set())
  const last = useRef(null)
  // drop selections that no longer exist (row deleted, mapping changed) or belong to another sheet
  useEffect(() => { setSel(new Set()); last.current = null }, [sheet.name])
  const [q, setQ] = useState('')
  const [colFilter, setColFilter] = useState({})
  const [hideEmpty, setHideEmpty] = useState(true)
  const [valFilter, setValFilter] = useState({}) // { column: Set of allowed values }
  useEffect(() => { setQ(''); setColFilter({}); setValFilter({}) }, [sheet.name])
  const distinctOf = (k) => { const m = new Map(); for (const r of rows) m.set(r[k] ?? '', (m.get(r[k] ?? '') ?? 0) + 1); return m }

  // `view` = positions (into rows/ids) that pass the search + column filters
  const needle = q.trim().toLowerCase()
  const active = Object.entries(colFilter).filter(([, v]) => v.trim())
  const colIndex = Object.fromEntries(sheet.columns.map((c, k) => [c.name, k]))
  const valActive = Object.entries(valFilter)
  const view = rows.reduce((acc, r, i) => {
    if (needle && !r.some((v) => v.toLowerCase().includes(needle))) return acc
    if (valActive.some(([name, set]) => !set.has(r[colIndex[name]] ?? ''))) return acc
    if (active.some(([name, v]) => !(r[colIndex[name]] ?? '').toLowerCase().includes(v.trim().toLowerCase()))) return acc
    acc.push(i)
    return acc
  }, [])
  const filtering = view.length !== rows.length

  // "unique version": rows sharing a Version Name (all sizes of one version) count as one
  const keyCol = sheet.columns.findIndex((c) => c.name === 'Version Name')
  const hasKey = keyCol >= 0
  const [listOpen, setListOpen] = useState(false)
  const tplCol = sheet.columns.findIndex((c) => c.name === 'Template')
  useEffect(() => { setListOpen(false) }, [sheet.name])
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
  const del = (repIds) => { const list = membersOf(repIds); onDelete(list); setSel((s) => new Set([...s].filter((id) => !list.includes(id) && live.has(id)))) }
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
  const total = 36 + 44 + 44 + order.reduce((n, { c }) => n + w(c.name), 0)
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
        </div>
        <div className="header-actions">
          {shown.length > LIMIT && <span className="muted">Showing first {LIMIT}</span>}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input type="text" className="h-8 w-[220px] pl-8 pr-8" value={q} placeholder="Search all columns" aria-label="Search all columns" onChange={(e) => setQ(e.target.value)} />
            {q && <Button variant="ghost" size="icon-sm" className="absolute right-0.5 top-1/2 size-6 -translate-y-1/2" aria-label="Clear search" onClick={() => setQ('')}><X /></Button>}
          </div>
          {emptyCols.size > 0 && (
            <Button variant={hideEmpty ? 'secondary' : 'outline'} size="sm" onClick={() => setHideEmpty((h) => !h)}
              title={hideEmpty ? 'Show the columns that have no values' : 'Hide the columns that have no values'}>
              {hideEmpty ? `${emptyCols.size} empty hidden` : 'Hide empty'}
            </Button>
          )}
          <AppendMenu columns={sheet.columns} ops={appends} onApply={onAppend} onRemove={onRemoveAppend}
            filtered={{ count: view.length, ids: view.map((i) => ids[i]), isFiltered: filtering }}
            selected={{ count: membersOf(picked).length, ids: membersOf(picked) }}
            example={(col) => { const k = colIndex[col]; const r = rows[view[0]]; return r && k != null ? r[k] : null }} />
          {editCount > 0 && <Button variant="outline" size="sm" onClick={() => setConfirmReset(true)} title="Undo all manual cell edits on this tab">Reset edits ({editCount})</Button>}
          {(q || active.length > 0 || valActive.length > 0) && (
            <Button variant="outline" size="sm" onClick={() => { setQ(''); setColFilter({}); setValFilter({}) }}>Reset filters</Button>
          )}
          {picked.length > 0 && (<>
          <Button variant="outline" size="sm" onClick={() => setSel(new Set())}>Clear selection</Button>
          <Button variant="destructive" size="sm" onClick={() => del(picked)}>
            Delete selected{picked.length ? ` (${picked.length})` : ''}
          </Button>
          </>)}
          {deletedCount - inheritedDeleted > 0 && <Button variant="outline" size="sm" onClick={onRestore}>Restore deleted</Button>}
        </div>
      </div>
      <div className={`table-wrap ${dragging ? 'dragging' : ''}`} ref={wrapRef}>
        <table style={{ width: total }}>
          <colgroup>
            <col style={{ width: 36 }} />
            <col style={{ width: 44 }} />
            {order.map(({ c }) => <col key={c.name} style={{ width: w(c.name) }} />)}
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
              <th className="act" />
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, LIMIT).map((x, v) => {
              const i = x.pos
              return (
                <tr key={ids[i]} data-v={v} className={sel.has(ids[i]) ? 'selected' : ''} onMouseDown={(e) => startDrag(e, v)}>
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
                      ) : detectLang(val, c.name) ? <><span className="css-tag" title="Contains code · double-click to open the code editor">{detectLang(val, c.name).toUpperCase()}</span><code className="css-inline">{val}</code></> : val}
                    </td>
                  ) })}
                  <td className="act">
                    <Button variant="ghost" size="icon-sm" className="del hover:bg-err-bg hover:text-err" title={x.members.length > 1 ? `Delete this version (${x.members.length} rows)` : 'Delete this row from the export'}
                      aria-label={`Delete row ${i + 1}`} onClick={() => del([ids[i]])}>
                      <Trash2 />
                    </Button>
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && (
              <tr className="none"><td colSpan={order.length + 3}>{rows.length ? 'No rows match the current search / filters.' : 'No rows.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>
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
        <DialogContent className="max-h-[80vh] gap-3 sm:max-w-xl" aria-describedby="uv-desc">
          <DialogHeader>
            <DialogTitle>Unique versions</DialogTitle>
            <DialogDescription id="uv-desc">{groups.size} {groups.size === 1 ? 'version' : 'versions'} · {view.length} rows{filtering ? ' (filtered)' : ''} · click one to filter the table</DialogDescription>
          </DialogHeader>
          <ol className="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-auto p-0">
            {[...groups.entries()].map(([name, members]) => (
              <li key={name}>
                <Button variant="ghost" className="h-auto w-full justify-between gap-3 px-3 py-2 text-left font-normal"
                  onClick={() => { setColFilter((f) => ({ ...f, 'Version Name': name })); setListOpen(false) }}>
                  <span className="min-w-0 truncate font-semibold">{name || '(blank)'}</span>
                  <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                    {tplCol >= 0 && members.map((i) => <Badge key={i} variant="outline" className="font-normal">{rows[i][tplCol]}</Badge>)}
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
