import { shortName } from './matrix.js'

/**
 * A mapping for one feed column is one of:
 *   { mode: 'none' }
 *   { mode: 'column', column, fill }          – copy a matrix column
 *   { mode: 'custom', text, fill }            – free text with {Matrix column} tokens
 * `fill` = fill blank cells from the first non-blank value in the same group.
 */
export const NONE = { mode: 'none' }

const norm = (s) => shortName(s).toLowerCase().replace(/[^a-z0-9]/g, '')

const SYNONYMS = {
  template: ['widthxheight'],
  copyheading: ['headline'],
  copylegal: ['legal'],
  imgbackground: ['imagelink'],
  logoimage: ['logodevicemark'],
}

export function autoMapSheet(sheet, matrixColumns, isMain) {
  const byNorm = Object.fromEntries(matrixColumns.map((c) => [norm(c), c]))
  const has = (n) => matrixColumns.find((c) => norm(c) === n)
  const map = {}
  for (const col of sheet.columns) {
    const n = norm(col.name)
    const hit = byNorm[n] ?? SYNONYMS[n]?.map((s) => byNorm[s]).find(Boolean)
    if (hit) {
      const content = ['copyheading', 'copylegal', 'imgbackground', 'logoimage'].includes(n)
      map[col.name] = { mode: 'column', column: hit, fill: content }
    }
  }
  const phase = has('namingphase')
  const iter = has('namingiteration')
  const ver = has('namingadversion')
  if (isMain && phase && iter && ver) {
    map['Version Name'] = { mode: 'custom', text: `{${phase}}-{${iter}}-{${ver}}`, fill: false }
  }
  return map
}

/** Smart default for the lookup sheets' key column: the first matrix-backed column on that sheet. */
export function autoKeyForLookup(sheet, map) {
  const cands = sheet.columns.filter((c) => c.name !== 'Version Name' && c.name !== 'Template' && map[c.name]?.mode === 'column')
  const first = cands.find((c) => /code/i.test(c.name)) ?? cands[0]
  return first ? { mode: 'column', column: map[first.name].column, fill: false } : null
}

export function autoGroupColumns(matrixColumns) {
  return matrixColumns.filter((c) => ['namingphase', 'namingiteration'].includes(norm(c)))
}

// a macro token is a plain column name: braces holding CSS ("{ color: red; }") contain : ; or line breaks and stay literal
const TOKEN = /\{([^{}:;\n]+)\}/g
export const tokensIn = (text) => [...text.matchAll(TOKEN)].map((m) => m[1].trim())

// Macro tokens match matrix columns case-insensitively, ignoring spaces/_/-: {naming_adversion} = naming_adVersion
const loose = (s) => s.toLowerCase().replace(/[\s_-]+/g, '')
export function resolveToken(columns, token) {
  return columns.find((c) => c === token) ?? columns.find((c) => c.toLowerCase() === token.toLowerCase()) ?? columns.find((c) => loose(c) === loose(token))
}
// {width} / {height} are derived from a "width x height" column (e.g. 1440x1800) when the matrix has no such columns
const dimsColumn = (columns) => columns.find((c) => loose(c) === 'widthxheight')
const isDim = (columns, token) => ['width', 'height'].includes(loose(token)) && !resolveToken(columns, token) && !!dimsColumn(columns)
export const unknownTokens = (columns, text) => tokensIn(text ?? '').filter((t) => !resolveToken(columns, t) && !isDim(columns, t))

export function expand(columns, text, row) {
  return (text ?? '').replace(TOKEN, (_, k) => {
    const t = k.trim()
    const col = resolveToken(columns, t)
    if (col) return row[col] ?? ''
    if (isDim(columns, t)) {
      const [w = '', h = ''] = (row[dimsColumn(columns)] ?? '').split(/x/i)
      return loose(t) === 'width' ? w.trim() : h.trim()
    }
    return ''
  })
}

function evaluate(m, row, columns) {
  if (m.mode === 'column') return row[m.column] ?? ''
  if (m.mode === 'custom') return expand(columns, m.text, row)
  return ''
}

// a mapping is "blank" for a row when everything it pulls from the matrix is empty
function isBlank(m, row, columns) {
  if (m.mode === 'column') return !row[m.column]
  const toks = tokensIn(m.text ?? '')
  return toks.length ? toks.every((t) => !expand(columns, `{${t}}`, row)) : !m.text
}

export const isActive = (m) =>
  m && ((m.mode === 'column' && m.column) || (m.mode === 'custom' && m.text))

// User operations layered on the generated rows, applied strictly in the order they were made, so an
// append after an edit appends to the edited value, and an edit after an append replaces the result.
//   { type: 'append', column, text, ids }   |   { type: 'edit', id, column, value }
// `original[id][column]` = the cell's value just before its (latest) manual edit, used to revert by typing it back.
function applyOps(sheet, vals, ids, list = []) {
  const ci = (name) => sheet.columns.findIndex((c) => c.name === name)
  const ops = list
    .map((o) => ({
      ...o,
      ci: ci(o.column),
      set: o.type === 'append' ? new Set(o.ids) : null,
    }))
    .filter((o) => o.type !== 'replace' && o.ci >= 0) // saved find & replace steps from older versions are ignored
  const original = {}
  if (!ops.length) return { out: vals, original }
  const out = vals.map((row) => [...row])
  const at = new Map(ids.map((id, j) => [id, j]))
  for (const o of ops) {
    if (o.type === 'edit') {
      const j = at.get(o.id)
      if (j == null) continue
      ;(original[o.id] ??= {})[o.column] = out[j][o.ci]
      out[j][o.ci] = o.value
    } else {
      for (const id of o.set) {
        const j = at.get(id)
        if (j != null) out[j][o.ci] = o.override ? o.text : (out[j][o.ci] ?? '') + o.text
      }
    }
  }
  return { out, original }
}

/**
 * Builds the output rows for every feed sheet.
 * Sheets with no active mapping are carried over unchanged (their template rows).
 */
export function buildOutputs(feed, matrix, mappings, groupColumns, rowModes, deleted = {}, ops = {}, locale = null) {
  // locale = { rows (joined locale rows aligned with matrix.rows, null = unmatched), columns, localized: { sheet: [feed columns] } }
  // fill-down is evaluated on the *source* rows so the group key is always the matrix value
  const groupKey = (row) => groupColumns.map((g) => row[g] ?? '').join('\u0001')
  const out = {}
  const edited = {} // { sheet: { rowId: { column: valueBeforeEdit } } }
  const ids = {} // stable id of each output row (its source row index), used for deleting rows
  const flags = {} // { sheet: { rowId: { column: 'same' | 'blank' } } } — localized cells that look untranslated
  const report = {}
  for (const sheet of feed.sheets) {
    const map = mappings[sheet.name] ?? {}
    const active = sheet.columns.filter((c) => isActive(map[c.name]))
    if (!active.length) {
      const gone = new Set(deleted[sheet.name] ?? [])
      const keep = sheet.rows.map((_, i) => i).filter((i) => !gone.has(i))
      const e = applyOps(sheet, keep.map((i) => sheet.columns.map((c) => sheet.rows[i][c.name] ?? '')), keep, ops[sheet.name])
      out[sheet.name] = e.out
      edited[sheet.name] = e.original
      ids[sheet.name] = keep
      report[sheet.name] = { generated: false, count: keep.length, deleted: sheet.rows.length - keep.length }
      continue
    }
    const firstSeen = {} // `${colName}|${group}` → first non-blank value
    const firstSeenEn = {} // same, for the base (EN) value of a localized column — used to spot untranslated cells
    const loc = new Set(locale?.localized?.[sheet.name] ?? [])
    const lines = matrix.rows.map((row, idx) => {
      const g = groupKey(row)
      const lrow = locale ? locale.rows[idx] ?? null : null
      const flag = {}
      const vals = sheet.columns.map((c) => {
        const m = map[c.name]
        if (!isActive(m)) return ''
        const fromLocale = loc.has(c.name)
        // a localized column reads from the locale matrix; an unmatched row yields blanks
        const src = fromLocale ? lrow ?? {} : row
        const cols = fromLocale ? locale.columns : matrix.columns
        let v = evaluate(m, src, cols)
        if (m.fill && groupColumns.length) {
          const k = `${c.name}|${g}`
          if (!isBlank(m, src, cols)) firstSeen[k] ??= v
          else if (firstSeen[k] != null) v = firstSeen[k]
        }
        if (fromLocale) {
          let en = evaluate(m, row, matrix.columns)
          if (m.fill && groupColumns.length) {
            const k = `${c.name}|${g}`
            if (!isBlank(m, row, matrix.columns)) firstSeenEn[k] ??= en
            else if (firstSeenEn[k] != null) en = firstSeenEn[k]
          }
          if (en !== '' && v === '') flag[c.name] = 'blank'
          else if (en !== '' && v === en) flag[c.name] = 'same'
        }
        return v
      })
      return { idx, vals, flag }
    })
    let rows = lines
    if ((rowModes[sheet.name] ?? 'all') === 'unique') {
      const seen = new Set()
      rows = lines.filter((l) => {
        const k = l.vals.join('\u0001')
        return seen.has(k) ? false : (seen.add(k), true)
      })
    }
    const gone = new Set(deleted[sheet.name] ?? [])
    const kept = rows.filter((r) => !gone.has(r.idx))
    ids[sheet.name] = kept.map((r) => r.idx)
    const e = applyOps(sheet, kept.map((r) => r.vals), ids[sheet.name], ops[sheet.name])
    out[sheet.name] = e.out
    edited[sheet.name] = e.original
    flags[sheet.name] = Object.fromEntries(kept.filter((r) => Object.keys(r.flag).length).map((r) => [r.idx, r.flag]))
    report[sheet.name] = { generated: true, count: kept.length, deleted: rows.length - kept.length }
  }
  return { out, ids, edited, flags, report }
}

export function seedMappings(feed, matrix) {
  const mappings = {}
  feed.sheets.forEach((s, i) => (mappings[s.name] = autoMapSheet(s, matrix.columns, i === 0)))
  const main = mappings[feed.sheets[0].name]
  feed.sheets.slice(1).forEach((s) => {
    const m = mappings[s.name]
    // a lookup sheet is only rebuilt from columns the matrix actually has data for
    for (const k of Object.keys(m)) if (!matrix.rows.some((r) => r[m[k].column])) delete m[k]
    if (m.Template == null && main.Template) m.Template = main.Template
    const key = autoKeyForLookup(s, m)
    // lookup sheets only become "generated" when something on them maps to the matrix
    if (key && Object.keys(m).some((k) => k !== 'Template')) m['Version Name'] = key
    else delete m.Template
  })
  return mappings
}

/** Which mapped feed columns have different values in the locale matrix → good candidates to localize. */
export function suggestLocalized(feed, matrix, mappings, locColumns, joinedRows) {
  const result = {}
  for (const sh of feed.sheets) {
    const map = mappings[sh.name] ?? {}
    const cols = sh.columns.filter((c) => {
      const m = map[c.name]
      if (!isActive(m)) return false
      return matrix.rows.some((row, i) => joinedRows[i] && evaluate(m, row, matrix.columns) !== evaluate(m, joinedRows[i], locColumns))
    }).map((c) => c.name)
    if (cols.length) result[sh.name] = cols
  }
  return result
}
