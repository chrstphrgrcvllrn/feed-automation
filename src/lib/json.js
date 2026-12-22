/** JSON helpers. Formatting works on the text (not JSON.parse → stringify) so numbers such as 12345678901234567890 are never rounded. */

export function isJson(value) {
  const t = (value ?? '').trim()
  if (t.length < 2 || !/^[{[]/.test(t) || !/[}\]]$/.test(t)) return false
  try { const v = JSON.parse(t); return v !== null && typeof v === 'object' } catch { return false }
}

const ws = /\s/

export function formatJson(src, indent = '  ') {
  let out = ''
  let depth = 0
  let i = 0
  const n = src.length
  const nl = () => '\n' + indent.repeat(depth)
  while (i < n) {
    const ch = src[i]
    if (ch === '"') {
      let j = i + 1
      while (j < n && src[j] !== '"') { if (src[j] === '\\') j++; j++ }
      out += src.slice(i, j + 1)
      i = j + 1
    } else if (ws.test(ch)) i++
    else if (ch === '{' || ch === '[') {
      let k = i + 1
      while (k < n && ws.test(src[k])) k++
      const close = ch === '{' ? '}' : ']'
      if (src[k] === close) { out += ch + close; i = k + 1 } else { depth++; out += ch + nl(); i++ }
    } else if (ch === '}' || ch === ']') { depth = Math.max(0, depth - 1); out += nl() + ch; i++ }
    else if (ch === ',') { out += ',' + nl(); i++ }
    else if (ch === ':') { out += ': '; i++ }
    else { out += ch; i++ }
  }
  return out
}

export function minifyJson(src) {
  let out = ''
  let i = 0
  const n = src.length
  while (i < n) {
    const ch = src[i]
    if (ch === '"') {
      let j = i + 1
      while (j < n && src[j] !== '"') { if (src[j] === '\\') j++; j++ }
      out += src.slice(i, j + 1)
      i = j + 1
    } else { if (!ws.test(ch)) out += ch; i++ }
  }
  return out
}

/** null when valid, otherwise { line, col, message }. */
export function jsonError(src) {
  if (!src.trim()) return { line: 1, col: 1, message: 'Empty' }
  try { JSON.parse(src); return null } catch (e) {
    const msg = String(e.message)
    let pos = /position (\d+)/.exec(msg)?.[1]
    let line, col
    const lc = /line (\d+) column (\d+)/.exec(msg)
    if (lc) { line = Number(lc[1]); col = Number(lc[2]) }
    else {
      pos = pos != null ? Number(pos) : src.length
      const before = src.slice(0, pos).split('\n')
      line = before.length
      col = before[before.length - 1].length + 1
    }
    return { line, col, message: msg.replace(/, "[\s\S]*" is not valid JSON$/, '').replace(/ in JSON at position \d+.*/, '').replace(/ \(line \d+ column \d+\)/, '').replace(/^JSON\.parse: /, '') }
  }
}

/** Highlight tokens [{ t, c }]; concatenated they equal the source exactly. */
export function highlightJson(src) {
  const out = []
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(\btrue\b|\bfalse\b|\bnull\b)|([{}[\]])|([,:])|([\s\S])/g
  let m
  while ((m = re.exec(src))) {
    if (m[1]) {
      if (m[2]) { out.push({ t: m[1], c: 'tk-prop' }); out.push({ t: m[2], c: 'tk-punct' }) } else out.push({ t: m[1], c: 'tk-string' })
    } else if (m[3]) out.push({ t: m[0], c: 'tk-number' })
    else if (m[4]) out.push({ t: m[0], c: 'tk-at' })
    else if (m[5]) out.push({ t: m[0], c: 'tk-brace' })
    else if (m[6]) out.push({ t: m[0], c: 'tk-punct' })
    else out.push({ t: m[0], c: '' })
  }
  return out
}
