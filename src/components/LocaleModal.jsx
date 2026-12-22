import { useMemo, useRef, useState } from 'react'
import { ArrowPathIcon as RefreshCw } from '@heroicons/react/24/outline'
import { readMatrix } from '../lib/matrix.js'
import { joinRows, suggestKeys, guessLocaleName } from '../lib/locale.js'
import { suggestLocalized } from '../lib/mapping.js'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/** Create / edit a localization: upload its matrix, choose how rows are matched, pick which feed columns it localizes. */
export default function LocaleModal({ feed, matrix, mappings, groupColumns, initial, takenNames, onSave, onRemove, onClose }) {
  const editing = !!initial
  const [name, setName] = useState(initial?.name ?? '')
  const [loc, setLoc] = useState(initial?.matrix ?? null)
  const [keys, setKeys] = useState(initial?.keys ?? [])
  const [byOrder, setByOrder] = useState(initial?.byOrder ?? false)
  const [inherit, setInherit] = useState(initial?.inherit !== false)
  const [localized, setLocalized] = useState(initial?.localized ?? {})
  const [err, setErr] = useState('')
  const [confirmRemove, setConfirmRemove] = useState(false)
  const input = useRef(null)

  const join = useMemo(() => (loc ? joinRows(matrix, loc, keys, byOrder) : null), [loc, matrix, keys, byOrder])
  const common = useMemo(() => (loc ? matrix.columns.filter((c) => loc.columns.includes(c)) : []), [loc, matrix])
  const missingCols = useMemo(() => (loc ? matrix.columns.filter((c) => !loc.columns.includes(c)) : []), [loc, matrix])

  const detect = (l = loc, j = join) => l && j && setLocalized(suggestLocalized(feed, matrix, mappings, l.columns, j.rows))

  const onFile = async (file) => {
    if (!file) return
    setErr('')
    try {
      const l = await readMatrix(file)
      const k = suggestKeys(matrix, l)
      const j = joinRows(matrix, l, k, false)
      setLoc(l); setKeys(k); setByOrder(false)
      // don't pre-fill a name that is just EN's own market (e.g. a localized matrix whose langmarket column was never updated)
      const guess = guessLocaleName(l)
      if (!name.trim() && guess && guess !== guessLocaleName(matrix)) setName(guess)
      setLocalized(suggestLocalized(feed, matrix, mappings, l.columns, j.rows))
    } catch (e) { setErr(`Could not read ${file.name}: ${e.message}`) }
  }

  // sheets with at least one mapped column are the only ones that can be localized
  const sheets = feed.sheets.map((sh) => ({ sh, cols: sh.columns.filter((c) => mappings[sh.name]?.[c.name]) })).filter((x) => x.cols.length)
  const isOn = (sheet, col) => (localized[sheet] ?? []).includes(col)
  const toggle = (sheet, col) => setLocalized((l) => {
    const cur = l[sheet] ?? []
    const next = cur.includes(col) ? cur.filter((c) => c !== col) : [...cur, col]
    const n = { ...l, [sheet]: next }
    if (!next.length) delete n[sheet]
    return n
  })
  const total = Object.values(localized).reduce((n, a) => n + a.length, 0)
  const dupName = takenNames.some((n) => n.toLowerCase() === name.trim().toLowerCase())
  const canSave = !!loc && name.trim() && !dupName && join && join.matched > 0

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[820px] gap-0 p-0 sm:max-w-[820px]" aria-describedby="loc-desc">
        <DialogHeader className="border-b px-6 py-5">
          <DialogTitle>{editing ? `Localization · ${initial.name}` : 'Add a localization'}</DialogTitle>
          <DialogDescription id="loc-desc">Output rows stay the EN rows. The columns you pick below read their values from this matrix instead.</DialogDescription>
        </DialogHeader>

        <div className="locale-body">
          <div className="lm-grid">
            <div className="grid gap-1.5">
              <Label htmlFor="loc-name">Name</Label>
              <Input id="loc-name" type="text" value={name} maxLength={24} placeholder="e.g. de-DE" onChange={(e) => setName(e.target.value)} />
              {dupName && <span className="bad-token">A localization with this name already exists.</span>}
            </div>
            <div className="grid gap-1.5">
              <Label>Localized matrix (.csv)</Label>
              <Button variant="outline" className="justify-start" onClick={() => input.current.click()}>{loc ? <><RefreshCw /> Replace · {loc.fileName ?? 'matrix'}</> : 'Choose file…'}</Button>
              <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => { onFile(e.target.files[0]); e.target.value = '' }} />
              {loc && <span className="muted small">{loc.rows.length} rows · {loc.columns.length} columns{loc.skipped ? ` · ${loc.skipped} repeated header skipped` : ''}</span>}
            </div>
          </div>
          {err && <Alert variant="destructive">{err}</Alert>}

          {loc && join && (
            <>
              <section className="lm-sec">
                <h4>1 · Match rows to the EN matrix</h4>
                <p className="muted small">Pick columns whose values are the <b>same in every market</b> (version, size…). Don’t use Job Number or the language column.</p>
                <div className="chips">
                  {common.map((c) => (
                    <Button key={c} size="xs" className="max-w-full rounded-full font-normal" variant={keys.includes(c) && !byOrder ? 'default' : 'outline'} disabled={byOrder} title={c}
                      onClick={() => setKeys(keys.includes(c) ? keys.filter((k) => k !== c) : [...keys, c])}><span className="truncate">{c}</span></Button>
                  ))}
                </div>
                <div className="lm-row">
                  <Label className="cursor-pointer font-normal"><Checkbox checked={byOrder} onCheckedChange={(v) => setByOrder(v === true)} /> Match by row order instead (row 1 ↔ row 1)</Label>
                  <Button variant="link" size="xs" onClick={() => { setKeys(suggestKeys(matrix, loc)); setByOrder(false) }}>Auto-detect keys</Button>
                </div>
                <div className={`match ${join.matched === join.total ? 'good' : join.matched ? 'warn' : 'bad'}`}>
                  <strong>{join.matched} of {join.total}</strong> EN rows matched
                  {join.missing.length > 0 && <span> · {join.missing.length} EN row{join.missing.length === 1 ? '' : 's'} have no match</span>}
                  {join.extra.length > 0 && <span> · {join.extra.length} locale row{join.extra.length === 1 ? '' : 's'} unused</span>}
                  {join.ambiguous > 0 && <span> · ⚠ {join.ambiguous} key{join.ambiguous === 1 ? '' : 's'} shared by several EN rows — add another column</span>}
                  {join.duplicates > 0 && <span> · {join.duplicates} duplicate locale key{join.duplicates === 1 ? '' : 's'} (first used)</span>}
                </div>
                {missingCols.length > 0 && <p className="muted small">Columns missing from this matrix (read as blank): {missingCols.join(', ')}</p>}
                {join.missing.length > 0 && (
                  <details className="lm-missing">
                    <summary>Show unmatched EN rows</summary>
                    <ul>{join.missing.slice(0, 40).map((i) => <li key={i}>{matrix.rows[i][matrix.columns[0]]} · {matrix.rows[i].naming_adVersion ?? ''} · {matrix.rows[i].naming_dimensions ?? ''}</li>)}</ul>
                  </details>
                )}
              </section>

              <section className="lm-sec">
                <div className="lm-sec-head">
                  <h4>2 · Columns that come from this matrix <span className="muted small">({total} selected)</span></h4>
                  <Button variant="link" size="xs" onClick={() => detect()}>Auto-detect (columns whose values differ)</Button>
                </div>
                {sheets.map(({ sh, cols }) => (
                  <div key={sh.name} className="lm-sheet">
                    <span className="lm-sheet-name">{sh.name}</span>
                    <div className="chips">
                      {cols.map((c) => <Button key={c.name} size="xs" className="max-w-full rounded-full font-normal" variant={isOn(sh.name, c.name) ? 'default' : 'outline'} onClick={() => toggle(sh.name, c.name)}><span className="truncate">{c.name}</span></Button>)}
                    </div>
                  </div>
                ))}
                <p className="muted small">Anything not selected keeps reading the EN matrix. You can change this later from the Mapping tab.</p>
                <Label className="lm-inherit cursor-pointer items-start font-normal leading-normal">
                  <Checkbox className="mt-0.5" checked={inherit} onCheckedChange={(v) => setInherit(v === true)} />
                  <span><b>Inherit from EN</b> — keep EN’s manual edits, appends and deleted rows for every column that is <i>not</i> selected above (e.g. CSS you typed into <code>css_version</code>).</span>
                </Label>
              </section>
            </>
          )}
        </div>

        <DialogFooter className="items-center border-t px-6 py-4">
          {editing && (confirmRemove
            ? <><span className="mr-auto text-[13px] text-err">Remove “{initial.name}” and its edits?</span><Button variant="destructive" size="sm" onClick={() => onRemove(initial.id)}>Yes, remove</Button><Button variant="outline" size="sm" onClick={() => setConfirmRemove(false)}>Keep</Button></>
            : <Button variant="outline" size="sm" className="mr-auto" onClick={() => setConfirmRemove(true)}>Remove localization</Button>)}
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!canSave}
            onClick={() => onSave({ id: initial?.id, name: name.trim(), matrix: loc, keys, byOrder, localized, inherit })}>
            {editing ? 'Save changes' : 'Add localization'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
