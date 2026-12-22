import Papa from 'papaparse'

/** Parses the matrix CSV into { columns, rows }. Headers keep their raw text (incl. line breaks). */
export function readMatrix(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      skipEmptyLines: 'greedy',
      complete: ({ data }) => {
        const [head, ...body] = data
        if (!head) return reject(new Error('The matrix is empty'))
        // Keys are the first line of each header ("naming_adVersion\n(Free text…)" → "naming_adVersion")
        const seen = {}
        const columns = head.map((raw, index) => {
          const base = shortName(raw) || `Column ${index + 1}`
          seen[base] = (seen[base] ?? 0) + 1
          return { key: seen[base] > 1 ? `${base} (${seen[base]})` : base, index }
        })
        const all = body.map((r) => Object.fromEntries(columns.map((c) => [c.key, (r[c.index] ?? '').trim()])))
        // sheets exported from trackers often repeat the header row between sections
        const isRepeatedHeader = (row) =>
          columns.filter((c) => row[c.key] && row[c.key] === shortName(head[c.index])).length >= 3
        const rows = all.filter((r) => !isRepeatedHeader(r))
        resolve({ columns: columns.map((c) => c.key), rows, skipped: all.length - rows.length, fileName: file.name })
      },
      error: reject,
    })
  })
}

/** Short label: first line of a header, e.g. "naming_adVersion\n(Free text…)" → "naming_adVersion". */
export const shortName = (key) => key.split('\n')[0].trim()
