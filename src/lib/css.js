/** Helpers for cells that hold CSS (e.g. focalPoint = "#imgBackground { transform: translate(…) }"). */

// a rule block "selector { prop: value }", or any value in a css_* column that contains declarations
const RULE = /[^{}]+\{[^{}]*:[^{}]*\}/
const DECLS = /^\s*(?:[-\w]+\s*:[^;{}]+;?\s*)+$/
export function isCss(value, column = '') {
  if (!value || value.length < 6) return false
  if (RULE.test(value) || /@(media|keyframes|font-face|import)\b/.test(value)) return true
  return /(^css|css$|_css)/i.test(column) && DECLS.test(value)
}

// split text into chunks ending at ; { } — ignoring those inside (), [] and quotes, and inside comments
function* chunks(src) {
  let i = 0
  const n = src.length
  while (i < n) {
    if (src.startsWith('/*', i)) {
      const end = src.indexOf('*/', i + 2)
      const stop = end < 0 ? n : end + 2
      yield { text: src.slice(i, stop), end: '', comment: true }
      i = stop
      continue
    }
    let j = i
    let depth = 0
    let quote = ''
    while (j < n) {
      const ch = src[j]
      if (quote) { if (ch === '\\') j++; else if (ch === quote) quote = '' }
      else if (ch === '"' || ch === "'") quote = ch
      else if (ch === '(' || ch === '[') depth++
      else if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1)
      else if (!depth && (ch === ';' || ch === '{' || ch === '}')) break
      else if (!depth && ch === '/' && src[j + 1] === '*') break
      j++
    }
    yield { text: src.slice(i, j), end: j < n && src[j] !== '/' ? src[j] : '' }
    i = j < n && src[j] !== '/' ? j + 1 : j
  }
}

export function formatCss(src, indent = '  ') {
  let out = ''
  let depth = 0
  const pad = () => indent.repeat(depth)
  for (const c of chunks(src)) {
    const t = c.text.replace(/\s+/g, ' ').trim()
    if (c.comment) { out += `${pad()}${c.text.trim()}\n`; continue }
    if (c.end === '{') { out += `${pad()}${t} {\n`; depth++ }
    else if (c.end === '}') {
      if (t) out += `${pad()}${decl(t)};\n`
      depth = Math.max(0, depth - 1)
      out += `${pad()}}\n`
    } else if (t) out += `${pad()}${decl(t)}${c.end === ';' ? ';' : ''}\n`
  }
  return out.replace(/\n+$/, '')
}
const decl = (t) => t.replace(/^([-\w]+)\s*:\s*/, '$1: ')

/** One line, e.g. "#a { transform: x; }" — the shape the feed templates use. */
export function minifyCss(src) {
  return formatCss(src).split('\n').map((l) => l.trim()).join(' ').replace(/\{ /g, '{ ').replace(/\s+/g, ' ').trim()
}

export function braceBalance(src) {
  let d = 0
  for (const c of chunks(src)) { if (c.end === '{') d++; else if (c.end === '}') d-- }
  return d // 0 = balanced
}

/** Syntax-highlight tokens: [{ t: text, c: className }] — concatenated they equal the source exactly. */
export function highlight(src) {
  const out = []
  const push = (t, c = '') => t && out.push({ t, c })
  const value = (v) => {
    const re = /(\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(!important)|(#[0-9a-fA-F]{3,8}\b)|(-?\d*\.?\d+(?:px|em|rem|%|vh|vw|deg|s|ms|fr|pt)?)|([-\w]+)(?=\()|(\s+|[^\s"'#\d!/-]+|.)/g
    let m
    while ((m = re.exec(v))) {
      if (m[1]) push(m[0], 'tk-comment')
      else if (m[2]) push(m[0], 'tk-string')
      else if (m[3]) push(m[0], 'tk-important')
      else if (m[4]) push(m[0], 'tk-color')
      else if (m[5]) push(m[0], 'tk-number')
      else if (m[6]) push(m[0], 'tk-fn')
      else push(m[0], 'tk-value')
    }
  }
  const selector = (s) => {
    const re = /(\/\*[\s\S]*?\*\/)|(#[-\w]+)|(\.[-\w]+)|(@[-\w]+)|(:{1,2}[-\w]+)|(\s+|.)/g
    let m
    while ((m = re.exec(s))) {
      if (m[1]) push(m[0], 'tk-comment')
      else if (m[2]) push(m[0], 'tk-id')
      else if (m[3]) push(m[0], 'tk-class')
      else if (m[4]) push(m[0], 'tk-at')
      else if (m[5]) push(m[0], 'tk-pseudo')
      else push(m[0], 'tk-selector')
    }
  }
  for (const c of chunks(src)) {
    if (c.comment) { push(c.text, 'tk-comment'); continue }
    if (c.end === '{') { selector(c.text); push('{', 'tk-brace') }
    else {
      const m = /^(\s*)([-\w]+)(\s*:)([\s\S]*)$/.exec(c.text)
      if (m) { push(m[1]); push(m[2], 'tk-prop'); push(m[3], 'tk-punct'); value(m[4]) }
      else selector(c.text)
      if (c.end === ';') push(';', 'tk-punct')
      else if (c.end === '}') push('}', 'tk-brace')
    }
  }
  return out
}
