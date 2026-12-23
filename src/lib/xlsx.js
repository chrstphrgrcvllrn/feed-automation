import JSZip from 'jszip'

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const parse = (xml) => new DOMParser().parseFromString(xml, 'application/xml')

export const colToIndex = (letters) => letters.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
export const indexToCol = (i) => {
  let s = ''
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s
  return s
}
const splitRef = (ref) => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)
  return { col: colToIndex(m[1]), row: Number(m[2]) }
}
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// XML 1.0 cannot carry most control characters
const clean = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')

function readSharedStrings(xml) {
  if (!xml) return []
  const doc = parse(xml)
  return [...doc.getElementsByTagNameNS(NS, 'si')].map((si) =>
    [...si.getElementsByTagNameNS(NS, 't')].map((t) => t.textContent).join(''),
  )
}

function cellText(c, shared) {
  const t = c.getAttribute('t')
  if (t === 'inlineStr') return [...c.getElementsByTagNameNS(NS, 't')].map((x) => x.textContent).join('')
  const v = c.getElementsByTagNameNS(NS, 'v')[0]
  if (!v) return ''
  return t === 's' ? shared[Number(v.textContent)] ?? '' : v.textContent
}

/**
 * Reads a feed workbook. Convention (Hoxton feed template): row 1 = title banner,
 * row 2 = column headers, row 3+ = data.
 */
export async function readFeed(file) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const text = (p) => zip.file(p)?.async('string')
  const wb = parse(await text('xl/workbook.xml'))
  const rels = parse(await text('xl/_rels/workbook.xml.rels'))
  const relTarget = {}
  for (const r of rels.getElementsByTagName('Relationship')) relTarget[r.getAttribute('Id')] = r.getAttribute('Target')
  const shared = readSharedStrings(await text('xl/sharedStrings.xml'))

  const sheets = []
  for (const s of wb.getElementsByTagNameNS(NS, 'sheet')) {
    const target = relTarget[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')]
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    const doc = parse(await text(path))
    const headers = []
    const rows = []
    for (const row of doc.getElementsByTagNameNS(NS, 'row')) {
      const r = Number(row.getAttribute('r'))
      if (r < 2) continue
      const cells = {}
      for (const c of row.getElementsByTagNameNS(NS, 'c')) cells[splitRef(c.getAttribute('r')).col] = cellText(c, shared)
      if (r === 2) {
        for (const [i, v] of Object.entries(cells)) if (v) headers[Number(i)] = v
      } else rows.push(cells)
    }
    const columns = headers.map((name, index) => ({ name, index })).filter(Boolean)
    sheets.push({
      name: s.getAttribute('name'),
      path,
      columns,
      rows: rows.map((cells) => Object.fromEntries(columns.map((c) => [c.name, cells[c.index] ?? '']))),
    })
  }
  return { zip, sheets, fileName: file.name }
}

/**
 * Writes `outputs` ({ [sheetName]: string[][] aligned to sheet.columns }) back into the
 * original workbook XML so images, widths, frozen panes and styles are untouched.
 */
export async function writeFeed(feed, outputs) {
  const zip = await JSZip.loadAsync(await feed.zip.generateAsync({ type: 'uint8array' }))
  for (const sheet of feed.sheets) {
    const data = outputs[sheet.name]
    if (!data) continue
    const doc = parse(await zip.file(sheet.path).async('string'))
    const sheetData = doc.getElementsByTagNameNS(NS, 'sheetData')[0]
    const rowEls = [...sheetData.getElementsByTagNameNS(NS, 'row')]
    const first = rowEls.find((r) => Number(r.getAttribute('r')) === 3)
    // style template: per-column style of the first data row (falls back to header row)
    const styleByCol = {}
    for (const c of (first ?? rowEls.find((r) => r.getAttribute('r') === '2'))?.getElementsByTagNameNS(NS, 'c') ?? []) {
      styleByCol[splitRef(c.getAttribute('r')).col] = c.getAttribute('s')
    }
    const rowStyle = first?.getAttribute('s')
    for (const r of rowEls) if (Number(r.getAttribute('r')) >= 3) sheetData.removeChild(r)

    let xml = ''
    data.forEach((values, i) => {
      const r = i + 3
      const attrs = rowStyle ? ` s="${rowStyle}" customFormat="1"` : ''
      let cells = ''
      sheet.columns.forEach((col, k) => {
        const v = clean(values[k] ?? '')
        const s = styleByCol[col.index] != null ? ` s="${styleByCol[col.index]}"` : ''
        const ref = `${indexToCol(col.index)}${r}`
        cells += v === '' ? `<c r="${ref}"${s}/>` : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
      })
      xml += `<row r="${r}"${attrs}>${cells}</row>`
    })
    const frag = parse(`<w xmlns="${NS}">${xml}</w>`)
    for (const n of [...frag.documentElement.childNodes]) sheetData.appendChild(doc.importNode(n, true))

    const dim = doc.getElementsByTagNameNS(NS, 'dimension')[0]
    const lastCol = Math.max(...sheet.columns.map((c) => c.index))
    if (dim) dim.setAttribute('ref', `A1:${indexToCol(lastCol)}${Math.max(2, data.length + 2)}`)
    zip.file(sheet.path, new XMLSerializer().serializeToString(doc))
  }
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    compression: 'DEFLATE',
  })
}

/** Reads every sheet of any workbook as a plain grid of strings (no header convention): { sheets: [{ name, grid }] }. */
export async function readGrids(file) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const text = (p) => zip.file(p)?.async('string')
  const wb = parse(await text('xl/workbook.xml'))
  const rels = parse(await text('xl/_rels/workbook.xml.rels'))
  const relTarget = {}
  for (const r of rels.getElementsByTagName('Relationship')) relTarget[r.getAttribute('Id')] = r.getAttribute('Target')
  const shared = readSharedStrings(await text('xl/sharedStrings.xml'))
  const sheets = []
  for (const s of wb.getElementsByTagNameNS(NS, 'sheet')) {
    const target = relTarget[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id')]
    const path = target.startsWith('/') ? target.slice(1) : `xl/${target}`
    const doc = parse(await text(path))
    const grid = []
    let width = 0
    for (const row of doc.getElementsByTagNameNS(NS, 'row')) {
      const r = Number(row.getAttribute('r')) - 1
      const cells = []
      for (const c of row.getElementsByTagNameNS(NS, 'c')) {
        const { col } = splitRef(c.getAttribute('r'))
        cells[col] = cellText(c, shared).trim()
        width = Math.max(width, col + 1)
      }
      grid[r] = cells
    }
    const dense = Array.from(grid, (r) => Array.from({ length: width }, (_, i) => r?.[i] ?? '')) // fills gaps between row numbers
    sheets.push({ name: s.getAttribute('name'), grid: dense })
  }
  return { fileName: file.name, sheets }
}
