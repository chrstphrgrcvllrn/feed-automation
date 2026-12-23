import Papa from 'papaparse'
import { readGrids } from './xlsx.js'

/** "IC image path" workbook: extra columns joined onto the matrix by a key column, then auto-mapped by name. */

// names compare without folder and without a file extension: "/ic/img/L663_SEE.jpg" = "L663_SEE"
const EXT = /\.(jpe?g|png|gif|webp|svg|psd|tiff?|mp4|mov)$/i
const val = (v) => {
  let t = String(v ?? '').trim()
  if (/[\\/]/.test(t)) t = t.split(/[\\/]/).pop()
  return t.replace(EXT, '').toLowerCase().replace(/\s+/g, ' ')
}
export const nameKey = val
const filled = (r) => r.filter((c) => c !== '').length

/** Header row (1-based): the first of the top rows that has several filled cells (skips a title banner). */
export function guessHeaderRow(grid) {
  const top = grid.slice(0, 6)
  const best = Math.max(0, ...top.map(filled))
  const i = top.findIndex((r) => filled(r) >= Math.max(2, Math.ceil(best * 0.6)))
  return i < 0 ? 1 : i + 1
}

/** { columns, rows } from a grid, using the given 1-based header row. Blank headers are dropped; empty rows skipped. */
export function tableFromGrid(grid, headerRow) {
  const head = grid[headerRow - 1] ?? []
  const seen = {}
  const columns = []
  head.forEach((h, index) => {
    if (!h) return
    seen[h] = (seen[h] ?? 0) + 1
    columns.push({ name: seen[h] > 1 ? `${h} (${seen[h]})` : h, index })
  })
  const rows = grid.slice(headerRow).filter((r) => r && filled(r) > 0).map((r) => Object.fromEntries(columns.map((c) => [c.name, r[c.index] ?? ''])))
  return { columns: columns.map((c) => c.name), rows }
}

/** Removes the columns a previous IC import added, so importing again replaces them. */
const stripIc = (matrix) => {
  const old = matrix.ic?.columns
  if (!old?.length) return matrix
  const drop = new Set(old)
  return { ...matrix, columns: matrix.columns.filter((c) => !drop.has(c)), rows: matrix.rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !drop.has(k)))), ic: undefined }
}

/** The column that holds the image path / url: by header, else the one whose values look like paths. */
export function guessPathCol(table, preferNot = '') {
  const byHead = table.columns.find((c) => c !== preferNot && /path|url|link|src|location/i.test(c))
  if (byHead) return byHead
  const looks = (c) => table.rows.filter((r) => /^(https?:)?[\\/]|[\\/].+\.[a-z0-9]{2,4}$|^https?:/i.test(r[c] ?? '')).length
  const best = table.columns.map((c) => [c, looks(c)]).sort((a, b) => b[1] - a[1])[0]
  return best && best[1] > 0 ? best[0] : ''
}


// ---- image columns of the feed: names that start with img / image / logo / icon … ----
const IMG = /^\s*(img|image|logo|icon|bg|background|asset|thumb|poster)/i

/** Feed columns that hold image names and are mapped from a matrix column: [{ sheet, feedCol, matrixCol }]. */
export function imageTargets(feed, mappings, origin = {}) {
  const out = []
  for (const s of feed.sheets) {
    for (const c of s.columns) {
      const m = mappings[s.name]?.[c.name]
      if (IMG.test(c.name) && m?.mode === 'column' && m.column) out.push({ sheet: s.name, feedCol: c.name, matrixCol: origin[m.column] ?? m.column }) // after an earlier import the mapping points at an IC column: go back to its source
    }
  }
  return out
}
const colsOf = (targets) => [...new Set(targets.map((t) => t.matrixCol))]

/** Header-guess fallback: the file column whose values match the most values in the targets' matrix columns. */
export function guessNameCol(table, matrix, targets) {
  const mc = colsOf(targets)
  const feedVals = new Set(matrix.rows.flatMap((r) => mc.map((c) => val(r[c]))).filter(Boolean))
  const scored = table.columns.map((c) => [c, table.rows.filter((r) => feedVals.has(val(r[c]))).length])
  const best = scored.sort((a, b) => b[1] - a[1])[0]
  return best && best[1] > 0 ? best[0] : table.columns.find((c) => /name|file/i.test(c)) ?? table.columns[0] ?? ''
}

/**
 * For every name in the file: how many matrix rows carry it in an image column (a hand-picked feed value counts instead),
 * the feed value it is tied to, and which matrix columns hold it.
 */
export function nameMatches(table, nameCol, matrix, targets, manual = {}) {
  const mc = colsOf(targets)
  const found = new Map() // value key -> { n, label, cols }
  for (const r of matrix.rows) {
    for (const c of mc) {
      const k = val(r[c])
      if (!k) continue
      const e = found.get(k) ?? { n: 0, label: r[c], cols: new Set() }
      e.n++
      e.cols.add(c)
      found.set(k, e)
    }
  }
  return table.rows.map((r) => {
    const name = r[nameCol]
    const auto = found.get(val(name))
    const pick = manual[name]
    const hit = auto ?? (pick ? found.get(val(pick)) : null)
    return { name, rows: hit?.n ?? 0, manual: !auto && !!pick, feed: hit?.label ?? '', cols: hit ? [...hit.cols] : [] }
  })
}

/** Names the feed's image columns hold that no name in the file found: the choices for a hand pairing. */
export function unmatchedFeedValues(table, nameCol, matrix, targets, manual = {}) {
  const taken = new Set([...table.rows.map((r) => val(r[nameCol])), ...Object.values(manual).map(val)])
  const out = new Map()
  for (const r of matrix.rows) for (const c of colsOf(targets)) { const v = (r[c] ?? '').trim(); if (v && !taken.has(val(v)) && !out.has(val(v))) out.set(val(v), v) }
  return [...out.values()].sort((x, y) => x.localeCompare(y, undefined, { numeric: true }))
}

/**
 * Adds one "path" column per matrix column that feeds an image column: the file's path where the name matches
 * (or was paired by hand), otherwise the original value, so nothing goes blank. Returns { matrix, added: { [matrixCol]: name } }.
 */
export function mergeIcPaths(matrixIn, table, nameCol, pathCol, targets, manual, fileName) {
  const matrix = stripIc(matrixIn)
  const index = new Map()
  for (const r of table.rows) { const k = val(r[nameCol]); if (k && !index.has(k)) index.set(k, r) }
  for (const [icName, feedValue] of Object.entries(manual)) { const row = index.get(val(icName)); if (row && feedValue) index.set(val(feedValue), row) }
  const taken = new Set(matrix.columns)
  const added = {}
  for (const m of colsOf(targets)) {
    let name = `${pathCol} (${m})`
    while (taken.has(name)) name += ' (IC)'
    taken.add(name)
    added[m] = name
  }
  const rows = matrix.rows.map((r) => {
    const extra = {}
    for (const [m, name] of Object.entries(added)) extra[name] = index.get(val(r[m]))?.[pathCol] || r[m] || ''
    return { ...r, ...extra }
  })
  return { matrix: { ...matrix, columns: [...matrix.columns, ...Object.values(added)], rows, ic: { fileName, columns: Object.values(added), origin: Object.fromEntries(Object.entries(added).map(([m, n]) => [n, m])), table, nameCol, pathCol, manual } }, added } // table + choices are kept so the import can be remapped later
}

/** Points every image column at its path column. */
export function applyIcPaths(mappings, targets, added) {
  const next = { ...mappings }
  for (const t of targets) next[t.sheet] = { ...(next[t.sheet] ?? {}), [t.feedCol]: { mode: 'column', column: added[t.matrixCol], fill: false } }
  return next
}

/** Reads the IC file as .xlsx (every sheet) or .csv (one sheet) into plain grids of strings. */
export function readIcFile(file) {
  if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv') return readGrids(file)
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      skipEmptyLines: 'greedy',
      error: reject,
      complete: ({ data }) => {
        const width = Math.max(0, ...data.map((r) => r.length))
        const grid = data.map((r) => Array.from({ length: width }, (_, i) => String(r[i] ?? '').trim()))
        resolve({ fileName: file.name, sheets: [{ name: 'CSV', grid }] })
      },
    })
  })
}

// ---- "did you mean": suggest the closest feed name (>= 70 % alike) for a file name that was not found ----
const letters = (v) => val(v).replace(/[^a-z0-9]/g, '')
function similarity(a, b) {
  if (!a || !b) return 0
  if (a === b) return 1
  const [s, l] = a.length <= b.length ? [a, b] : [b, a]
  let prev = Array.from({ length: s.length + 1 }, (_, i) => i)
  for (let i = 1; i <= l.length; i++) {
    const cur = [i]
    for (let j = 1; j <= s.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (l[i - 1] === s[j - 1] ? 0 : 1))
    prev = cur
  }
  const ratio = 1 - prev[s.length] / l.length
  return s.length >= 4 && l.includes(s) ? Math.max(ratio, 0.7 + 0.3 * (s.length / l.length)) : ratio
}

/** { [file name]: { value, score } } — best unused feed name per undetected file name, at least `min` alike, each feed name suggested once. */
export function suggestPairs(table, nameCol, matrix, targets, manual = {}, min = 0.7) {
  const names = nameMatches(table, nameCol, matrix, targets, manual).filter((n) => n.rows === 0 && n.name)
  const choices = unmatchedFeedValues(table, nameCol, matrix, targets, manual)
  const pairs = []
  for (const n of names) for (const c of choices) { const score = similarity(letters(n.name), letters(c)); if (score >= min) pairs.push({ name: n.name, value: c, score }) }
  pairs.sort((a, b) => b.score - a.score)
  const out = {}
  const used = new Set()
  for (const p of pairs) { if (out[p.name] || used.has(p.value)) continue; out[p.name] = { value: p.value, score: p.score }; used.add(p.value) }
  return out
}
