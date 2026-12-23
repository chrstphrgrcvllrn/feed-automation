import { useEffect, useMemo, useRef, useState } from 'react'
import { applyIcPaths, guessHeaderRow, guessNameCol, guessPathCol, imageTargets, mergeIcPaths, nameMatches, readIcFile, suggestPairs, tableFromGrid, unmatchedFeedValues } from '../lib/ic.js'
import { Button } from '@/components/ui/button'
import { Alert } from '@/components/ui/alert'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const Field = ({ label, children }) => <div className="grid gap-1.5"><Label className="text-xs font-semibold text-muted-foreground">{label}</Label>{children}</div>

/**
 * Upload the Hoxton / IC file (.xlsx or .csv). Everything is detected: the column that holds the names, the matching
 * column in the matrix, and the path column. Every name in the file is listed with whether the current feed uses it.
 */
export default function IcModal({ feed, matrix, mappings, initialFile, onApply, onClose }) {
  const saved = matrix.ic?.table ? matrix.ic : null // an earlier import: remap it without uploading the file again
  const [book, setBook] = useState(null)
  const [sheetIdx, setSheetIdx] = useState(0)
  const [headerRow, setHeaderRow] = useState(1)
  const [iKey, setIKey] = useState(saved?.nameCol ?? '')
  const [pCol, setPCol] = useState(saved?.pathCol ?? '')
  const [showAll, setShowAll] = useState(false)
  const [manual, setManual] = useState(saved?.manual ?? {}) // { file name: feed value } pairs chosen by hand for names that were not detected
  const [err, setErr] = useState('')
  const input = useRef(null)

  const targets = useMemo(() => imageTargets(feed, mappings, matrix.ic?.origin), [feed, mappings, matrix.ic])
  const grid = book?.sheets[sheetIdx]?.grid ?? []
  const table = useMemo(() => (book ? tableFromGrid(grid, headerRow) : saved?.table ?? null), [book, grid, headerRow, saved])

  const detect = (t) => {
    setIKey(guessNameCol(t, matrix, targets))
    setPCol(guessPathCol(t, '') || '')
  }
  const choose = (idx, row) => { setSheetIdx(idx); setHeaderRow(row); detect(tableFromGrid(book.sheets[idx].grid, row)) }

  const onFile = async (file) => {
    if (!file) return
    setErr('')
    try {
      const b = await readIcFile(file)
      if (!b.sheets.length) throw new Error('No sheets found')
      const idx = Math.max(0, b.sheets.findIndex((s) => s.grid.length > 1))
      const row = guessHeaderRow(b.sheets[idx].grid)
      setBook(b); setSheetIdx(idx); setHeaderRow(row); setShowAll(false); setManual({})
      detect(tableFromGrid(b.sheets[idx].grid, row))
    } catch (e) { setErr(`Could not read ${file.name}: ${e.message}`) }
  }

  useEffect(() => { if (initialFile) onFile(initialFile) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const ok = table && iKey && table.columns.includes(iKey) && targets.length > 0
  const names = useMemo(() => (ok ? nameMatches(table, iKey, matrix, targets, manual) : []), [ok, table, iKey, matrix, targets, manual])
  const choices = useMemo(() => (ok ? unmatchedFeedValues(table, iKey, matrix, targets, manual) : []), [ok, table, iKey, matrix, targets, manual])
  const setPair = (name, v) => setManual((m) => { const n = { ...m }; if (v) n[name] = v; else delete n[name]; return n })
  const suggestions = useMemo(() => (ok ? suggestPairs(table, iKey, matrix, targets, manual) : {}), [ok, table, iKey, matrix, targets, manual])
  const suggestedCount = Object.keys(suggestions).length
  const confirmAll = () => setManual((m) => ({ ...m, ...Object.fromEntries(Object.entries(suggestions).map(([k, v]) => [k, v.value])) }))
  const found = names.filter((n) => n.rows > 0).length
  const merged = useMemo(() => (ok && pCol ? mergeIcPaths(matrix, table, iKey, pCol, targets, manual, book?.fileName ?? saved.fileName) : null), [ok, table, iKey, pCol, targets, matrix, book, saved, manual])
  const shown = showAll ? names : names.slice(0, 60)
  const mappedRows = shown.filter((n) => n.rows > 0)
  const openRows = shown.filter((n) => n.rows === 0)
  const opts = (list) => list.map((c) => <option key={c} value={c}>{c}</option>)

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[94vh] w-[min(1280px,calc(100vw-2rem))] overflow-auto sm:max-w-[min(1280px,calc(100vw-2rem))]" aria-describedby="ic-desc">
        <DialogHeader>
          <DialogTitle>{saved ? 'Remap IC image paths' : 'Add IC image paths'}</DialogTitle>
          <DialogDescription id="ic-desc">Upload the Hoxton .csv / .xlsx. Its names are matched with the names in the feed’s image columns (img…, logo…) automatically, and the image path is mapped in.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-3">
          <input ref={input} type="file" accept=".xlsx,.csv,text/csv" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = '' }} />
          <Button variant="outline" onClick={() => input.current?.click()}>{book || saved ? 'Choose another file' : 'Choose .csv or .xlsx file'}</Button>
          <span className="truncate text-sm text-muted-foreground">{book ? book.fileName : saved ? `${saved.fileName} · saved, change the pairs below and remap` : matrix.ic ? `Current: ${matrix.ic.fileName} (choose the file again to remap)` : 'No file yet'}</span>
        </div>
        <details className="rounded-lg border bg-muted/40 px-3.5 py-2.5 text-sm" open={!table}>
          <summary className="cursor-pointer font-semibold">Where do I get the Hoxton .csv? Use the Chrome extension</summary>
          <ol className="m-0 mt-2 grid list-decimal gap-1 pl-5 text-[13px] text-muted-foreground">
            <li><a className="font-semibold text-[var(--blue)] hover:underline" href={`${import.meta.env.BASE_URL}hoxton-path-collector.zip`} download>Download hoxton-path-collector.zip</a> and unzip it (you get a folder called <b>hoxton-path-collector</b>).</li>
            <li>In Chrome open <b>chrome://extensions</b>, switch on <b>Developer mode</b> (top right), click <b>Load unpacked</b> and choose the unzipped folder. Pin “Hoxton Path Exporter” from the puzzle-piece menu.</li>
            <li>Open Hoxton, go to the <b>Content Library</b> and open the folder that holds your images. Subfolders are not included, so open each folder you need.</li>
            <li>Click the extension, then <b>Save CSV</b>. Wait until it says “Saved N assets…” (it can take a moment for big folders; it switches to grid view while it copies and switches back).</li>
            <li>Come back here and drop the saved <b>hoxton_….csv</b> on this dialog or choose it above. Repeat for more folders: importing again replaces the earlier file.</li>
          </ol>
          <p className="m-0 mt-2 text-xs text-muted-foreground">If the message says some assets could not be read, reload the Hoxton page and try again, otherwise the CSV is not complete.</p>
        </details>
        {targets.length === 0 && <Alert variant="destructive">No image columns are mapped in the feed yet. Map the columns that start with img or logo first (Mapping tab), then add the file.</Alert>}
        {err && <Alert variant="destructive">{err}</Alert>}
        {table && ok && (
          <div className="grid gap-4">
            <Alert variant={found ? 'default' : 'destructive'}>
              {found} of {names.length} names in the file are used in this feed · names read from “{iKey}”{pCol ? ` · image path from “${pCol}”` : ' · no path column found (pick one below)'}
            </Alert>

            <div className="grid gap-1.5">
              <div className="flex items-center justify-between"><Label className="text-xs font-semibold text-muted-foreground">Names in the file</Label>{suggestedCount > 0 && <Button size="xs" variant="outline" onClick={confirmAll}>Confirm {suggestedCount} suggested {suggestedCount === 1 ? "match" : "matches"}</Button>}</div>
              <div className="max-h-[42vh] overflow-auto rounded-lg border">
                <table className="w-full table-fixed border-collapse text-[13px]">
                  <colgroup><col className="w-10" /><col /><col className="w-80" /></colgroup>
                  <tbody>
                    {mappedRows.length > 0 && <tr><td colSpan={3} className="sticky top-0 z-[1] bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground">Mapped ({mappedRows.length})</td></tr>}
                    {mappedRows.map((n, i) => (
                      <tr key={n.name + i} className="border-b last:border-b-0">
                        <td className="w-8 px-2 py-1.5 text-center">{n.rows > 0 ? <span className="text-ok" title={n.manual ? 'Paired by hand' : 'Found in the feed'}>✓</span> : <span className="text-muted-foreground" title="Not used in this feed">–</span>}</td>
                        <td className={`max-w-none whitespace-normal break-all px-2 py-1.5 font-medium ${n.rows ? '' : 'text-muted-foreground'}`}>{n.name || '(blank)'}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right text-xs text-muted-foreground">
                          {n.rows > 0 && !n.manual ? (
                            <span title={`Feed value: ${n.feed}`}>{[...new Set(targets.filter((t) => n.cols.includes(t.matrixCol)).map((t) => t.feedCol))].join(', ')} · {n.rows} {n.rows === 1 ? 'row' : 'rows'}</span>
                          ) : (
                            <div className="flex flex-col items-end gap-1">
                              {suggestions[n.name] && !n.manual && (
                                <button type="button" onClick={() => setPair(n.name, suggestions[n.name].value)} title="Pair these two"
                                  className="max-w-full cursor-pointer whitespace-normal break-all text-left rounded-md border border-[var(--blue)] bg-[color-mix(in_srgb,var(--blue)_14%,transparent)] px-2 py-0.5 text-xs font-medium text-[var(--blue)] hover:bg-[color-mix(in_srgb,var(--blue)_24%,transparent)]">
                                  Use “{suggestions[n.name].value}” · {Math.round(suggestions[n.name].score * 100)}%
                                </button>
                              )}
                              <select aria-label={`Pair ${n.name} with a name in the feed`} value={manual[n.name] ?? ''} onChange={(e) => setPair(n.name, e.target.value)}
                                className={`h-7 w-64 text-xs ${n.manual ? 'border-[var(--blue)]' : ''}`}>
                                <option value="">{suggestions[n.name] ? 'Or pick another feed name…' : 'No match — pick a feed name…'}</option>
                                {manual[n.name] && <option value={manual[n.name]}>{manual[n.name]}</option>}
                                {choices.map((c) => <option key={c} value={c}>{c}</option>)}
                              </select>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                    {openRows.length > 0 && <tr><td colSpan={3} className="sticky top-0 z-[1] bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground">Not mapped yet ({openRows.length})</td></tr>}
                    {openRows.map((n, i) => (
                      <tr key={n.name + i} className="border-b last:border-b-0">
                        <td className="w-8 px-2 py-1.5 text-center">{n.rows > 0 ? <span className="text-ok" title={n.manual ? 'Paired by hand' : 'Found in the feed'}>✓</span> : <span className="text-muted-foreground" title="Not used in this feed">–</span>}</td>
                        <td className={`max-w-none whitespace-normal break-all px-2 py-1.5 font-medium ${n.rows ? '' : 'text-muted-foreground'}`}>{n.name || '(blank)'}</td>
                        <td className="whitespace-nowrap px-2 py-1.5 text-right text-xs text-muted-foreground">
                          {n.rows > 0 && !n.manual ? (
                            <span title={`Feed value: ${n.feed}`}>{[...new Set(targets.filter((t) => n.cols.includes(t.matrixCol)).map((t) => t.feedCol))].join(', ')} · {n.rows} {n.rows === 1 ? 'row' : 'rows'}</span>
                          ) : (
                            <div className="flex flex-col items-end gap-1">
                              {suggestions[n.name] && !n.manual && (
                                <button type="button" onClick={() => setPair(n.name, suggestions[n.name].value)} title="Pair these two"
                                  className="max-w-full cursor-pointer whitespace-normal break-all text-left rounded-md border border-[var(--blue)] bg-[color-mix(in_srgb,var(--blue)_14%,transparent)] px-2 py-0.5 text-xs font-medium text-[var(--blue)] hover:bg-[color-mix(in_srgb,var(--blue)_24%,transparent)]">
                                  Use “{suggestions[n.name].value}” · {Math.round(suggestions[n.name].score * 100)}%
                                </button>
                              )}
                              <select aria-label={`Pair ${n.name} with a name in the feed`} value={manual[n.name] ?? ''} onChange={(e) => setPair(n.name, e.target.value)}
                                className={`h-7 w-64 text-xs ${n.manual ? 'border-[var(--blue)]' : ''}`}>
                                <option value="">{suggestions[n.name] ? 'Or pick another feed name…' : 'No match — pick a feed name…'}</option>
                                {manual[n.name] && <option value={manual[n.name]}>{manual[n.name]}</option>}
                                {choices.map((c) => <option key={c} value={c}>{c}</option>)}
                              </select>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {names.length > 60 && <button type="button" className="w-fit text-xs text-[var(--blue)] hover:underline" onClick={() => setShowAll((v) => !v)}>{showAll ? 'Show fewer' : `Show all ${names.length} names`}</button>}
              {choices.length > 0 && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Feed names with no path in the file yet ({choices.length})</summary>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{choices.map((c) => <span key={c} className="rounded-md border px-1.5 py-0.5">{c}</span>)}</div>
                </details>
              )}
              <p className="m-0 text-xs text-muted-foreground">The “pick a feed name” lists come from the feed’s image columns: {[...new Set(targets.map((t) => t.feedCol))].join(', ')}.</p>
            </div>

            <div className="grid gap-1.5">
              <Label className="text-xs font-semibold text-muted-foreground">Mapped automatically ({targets.length})</Label>
              <ul className="m-0 grid max-h-40 list-none gap-1 overflow-auto p-0 text-sm">
                {targets.map((t) => (
                  <li key={t.sheet + t.feedCol} className="flex items-center gap-2">
                    <span className="font-medium">{t.sheet} · {t.feedCol}</span><span aria-hidden>←</span><span>{pCol || '—'} <span className="text-muted-foreground">(names from {t.matrixCol})</span></span>
                    <span className="ml-auto text-xs text-muted-foreground">name → image path</span>
                  </li>
                ))}
              </ul>
              <p className="m-0 text-xs text-muted-foreground">Names with no path in the file keep their original value, so nothing goes blank.</p>
            </div>
          </div>
        )}
        {table && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Detected wrongly? Change it</summary>
            <div className="mt-3 grid grid-cols-2 gap-3">
              {book && book.sheets.length > 1 && (
                <Field label="Sheet"><select value={sheetIdx} onChange={(e) => choose(Number(e.target.value), guessHeaderRow(book.sheets[Number(e.target.value)].grid))}>{book.sheets.map((s2, i) => <option key={s2.name} value={i}>{s2.name}</option>)}</select></Field>
              )}
              {book && (
                <Field label="Header row">
                  <select value={headerRow} onChange={(e) => choose(sheetIdx, Number(e.target.value))}>
                    {Array.from({ length: Math.min(6, grid.length) }, (_, i) => <option key={i} value={i + 1}>Row {i + 1}: {grid[i].filter(Boolean).slice(0, 3).join(' · ') || '(empty)'}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Names are in (file column)"><select value={iKey} onChange={(e) => { setIKey(e.target.value); setManual({}) }}>{opts(table.columns)}</select></Field>
              <Field label="Image path is in (file column)"><select value={pCol} onChange={(e) => setPCol(e.target.value)}><option value="">— none —</option>{opts(table.columns)}</select></Field>
            </div>
          </details>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={!merged || found === 0}
            onClick={() => onApply(merged.matrix, applyIcPaths(mappings, targets, merged.added), { columns: Object.keys(merged.added).length, mapped: targets.length })}>
            {saved && !book ? 'Remap' : 'Map'} {targets.length} image {targets.length === 1 ? 'column' : 'columns'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
