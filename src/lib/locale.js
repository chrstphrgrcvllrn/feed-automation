/** Localization helpers: join a locale matrix (e.g. DE) onto the base matrix (EN) and detect what to localize. */

const norm = (v) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const keyOf = (row, cols) => cols.map((c) => norm(row[c])).join('\u0001')

/**
 * Pairs every base (EN) row with its locale row.
 *   keys     – match on these columns' values (must be identical across markets, so not Job Number / langmarket)
 *   byOrder  – match the nth row to the nth row instead
 * Returns { rows (aligned with base rows; null = no match), matched, total, missing, extra, ambiguous, duplicates }
 */
export function joinRows(base, loc, keys = [], byOrder = false) {
  const total = base.rows.length
  if (byOrder) {
    const rows = base.rows.map((_, i) => loc.rows[i] ?? null)
    const matched = rows.filter(Boolean).length
    return {
      rows, matched, total, ambiguous: 0, duplicates: 0,
      missing: rows.flatMap((r, i) => (r ? [] : [i])),
      extra: loc.rows.map((_, i) => i).filter((i) => i >= total),
    }
  }
  const usable = keys.filter((k) => base.columns.includes(k) && loc.columns.includes(k))
  if (!usable.length) return { rows: base.rows.map(() => null), matched: 0, total, missing: base.rows.map((_, i) => i), extra: loc.rows.map((_, i) => i), ambiguous: 0, duplicates: 0 }
  const index = new Map()
  let duplicates = 0
  loc.rows.forEach((r, i) => { const k = keyOf(r, usable); if (index.has(k)) duplicates++; else index.set(k, i) })
  const baseCount = new Map()
  for (const r of base.rows) baseCount.set(keyOf(r, usable), (baseCount.get(keyOf(r, usable)) ?? 0) + 1)
  const used = new Set()
  const rows = base.rows.map((r) => {
    const li = index.get(keyOf(r, usable))
    if (li == null) return null
    used.add(li)
    return loc.rows[li]
  })
  return {
    rows, total, duplicates,
    matched: rows.filter(Boolean).length,
    missing: rows.flatMap((r, i) => (r ? [] : [i])),
    extra: loc.rows.map((_, i) => i).filter((i) => !used.has(i)),
    ambiguous: [...baseCount.values()].filter((n) => n > 1).length, // base keys shared by several rows → the key is not specific enough
  }
}

/** Picks key columns present in both matrices with (almost) the same values, adding more until base rows are unique. */
export function suggestKeys(base, loc) {
  const cand = base.columns
    .filter((c) => loc.columns.includes(c))
    .map((c) => {
      const a = new Set(base.rows.map((r) => norm(r[c])).filter(Boolean))
      const b = new Set(loc.rows.map((r) => norm(r[c])).filter(Boolean))
      const inter = [...a].filter((x) => b.has(x)).length
      return { c, d: a.size, jac: inter / (a.size + b.size - inter || 1) }
    })
    .filter((x) => x.d > 1 && x.jac >= 0.9)
    .sort((x, y) => x.d - y.d)
  const unique = (cols) => new Set(base.rows.map((r) => keyOf(r, cols))).size === base.rows.length
  const keys = []
  for (const x of cand) { keys.push(x.c); if (unique(keys)) break }
  return keys
}

/** The locale's language/market, read from a naming_langmarket-like column ("de-DE"). */
export function guessLocaleName(loc) {
  const col = loc.columns.find((c) => /langmarket|locale|language/i.test(c))
  if (!col) return ''
  const counts = new Map()
  for (const r of loc.rows) if (r[col]) counts.set(r[col], (counts.get(r[col]) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
}
