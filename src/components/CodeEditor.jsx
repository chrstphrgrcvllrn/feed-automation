import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownIcon as ArrowDown, ArrowUpIcon as ArrowUp, MagnifyingGlassIcon as Search, XMarkIcon as X } from '@heroicons/react/24/outline'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { braceBalance, formatCss, highlight as highlightCss, minifyCss } from '../lib/css.js'
import { formatJson, highlightJson, jsonError, minifyJson } from '../lib/json.js'

const LANGS = {
  css: {
    label: 'CSS', highlight: highlightCss, format: formatCss, minify: minifyCss, pairs: { '{': '}', '(': ')', '[': ']' },
    status: (t) => { const b = braceBalance(t); return b === 0 ? { ok: true, msg: '✓ braces balanced' } : { ok: false, msg: b > 0 ? `${b} unclosed “{”` : `${-b} extra “}”` } },
  },
  json: {
    label: 'JSON', highlight: highlightJson, format: formatJson, minify: minifyJson, pairs: { '{': '}', '[': ']', '"': '"' },
    status: (t) => { const e = jsonError(t); return e ? { ok: false, msg: `✗ line ${e.line}, col ${e.col}: ${e.message}` } : { ok: true, msg: '✓ valid JSON' } },
  },
}
const PRETTY_KEY = 'matrix-version-code-pretty'
const loadPretty = () => { try { return localStorage.getItem(PRETTY_KEY) !== '0' } catch { return true } }

/**
 * Modal code editor for CSS / JSON cells: line numbers, syntax colours, Tab indent, auto-close, validation.
 * Single-line values open in a Pretty view for reading; saving puts them back on one line, like the feed.
 */
export default function CodeEditor({ lang, column, value, onSave, onCancel }) {
  const L = LANGS[lang]
  const singleLine = !/\n/.test(value.trim())
  const [pretty, setPretty] = useState(() => singleLine && loadPretty())
  const initial = useMemo(() => (singleLine && pretty ? L.format(value) : value), []) // eslint-disable-line react-hooks/exhaustive-deps
  const [text, setText] = useState(initial)
  const ta = useRef(null)
  const find = useRef(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const hl = useRef(null)
  const gutter = useRef(null)
  const tokens = useMemo(() => L.highlight(text), [L, text])
  const lineJump = /^:(\d+)$/.exec(query.trim()) // ":42" = go to line 42
  const matches = useMemo(() => {
    const q = query.toLowerCase()
    if (!q || lineJump) return []
    const hay = text.toLowerCase()
    const found = []
    for (let i = hay.indexOf(q); i >= 0 && found.length < 5000; i = hay.indexOf(q, i + q.length)) found.push({ s: i, e: i + q.length })
    return found
  }, [query, text, lineJump])
  const cur = matches.length ? Math.min(active, matches.length - 1) : -1
  const lines = useMemo(() => text.split('\n').length, [text])
  const status = useMemo(() => L.status(text), [L, text])
  // split syntax tokens wherever a search match starts / ends
  const marked = useMemo(() => {
    if (!matches.length) return tokens
    const parts = []
    let off = 0
    let mi = 0
    for (const k of tokens) {
      const a = off
      const b = off + k.t.length
      while (mi < matches.length && matches[mi].e <= a) mi++
      let at = a
      let j = mi
      while (j < matches.length && matches[j].s < b) {
        const m = matches[j]
        const s0 = Math.max(m.s, at)
        const e0 = Math.min(m.e, b)
        if (s0 > at) parts.push({ t: k.t.slice(at - a, s0 - a), c: k.c })
        parts.push({ t: k.t.slice(s0 - a, e0 - a), c: k.c, hit: j === cur ? 2 : 1 })
        at = e0
        if (m.e <= b) j++; else break
      }
      if (at < b) parts.push({ t: k.t.slice(at - a), c: k.c })
      off = b
      mi = j
    }
    return parts
  }, [tokens, matches, cur])
  // the colour layer is split into ~40-line HTML blocks: React only rewrites the block whose text changed,
  // so typing stays fast in long values
  const hlBlocks = useMemo(() => {
    const blocks = []
    let html = ''
    let nl = 0
    for (const k of marked) {
      const t = k.t.replace(/&/g, '&amp;').replace(/</g, '&lt;')
      html += k.c || k.hit ? `<span class="${k.c}${k.hit ? (k.hit === 2 ? ' tk-hit active' : ' tk-hit') : ''}">${t}</span>` : t
      for (let i = k.t.indexOf('\n'); i >= 0; i = k.t.indexOf('\n', i + 1)) nl++
      if (nl >= 40) { blocks.push(html); html = ''; nl = 0 }
    }
    blocks.push(html + '\n')
    return blocks
  }, [marked])
  const gutterText = useMemo(() => Array.from({ length: lines }, (_, i) => i + 1).join('\n'), [lines])
  const dirty = text !== initial
  const asOneLine = singleLine && pretty // what gets saved: collapse the pretty view back to one line
  const output = () => (asOneLine ? L.minify(text) : text)

  useEffect(() => { ta.current?.focus() }, [])

  // scroll the editor so the given character offset (or line) is centred
  const LH = 20.8 // 13px font × 1.6 line-height
  const reveal = (offset, line) => {
    const el = ta.current
    if (!el) return
    const ln = line ?? text.slice(0, offset).split('\n').length - 1
    el.scrollTop = Math.max(0, ln * LH + 12 - el.clientHeight / 2)
    if (offset != null) {
      const col = offset - (text.lastIndexOf('\n', offset - 1) + 1)
      const x = col * 7.9
      if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 60) el.scrollLeft = Math.max(0, x - el.clientWidth / 2)
    }
    sync()
  }
  const goto = (i) => {
    if (!matches.length) return
    const k = (i + matches.length) % matches.length
    setActive(k)
    reveal(matches[k].s)
  }
  const onQuery = (v) => {
    setQuery(v)
    setActive(0)
    const q = v.toLowerCase()
    const m = /^:(\d+)$/.exec(v.trim())
    if (m) return reveal(null, Math.max(0, Math.min(lines, Number(m[1])) - 1))
    if (!q) return
    // first match at/after the caret, else from the top
    const from = ta.current?.selectionStart ?? 0
    const hay = text.toLowerCase()
    const at = hay.indexOf(q, from)
    const first = at >= 0 ? at : hay.indexOf(q)
    if (first >= 0) { let n = 0; for (let i = hay.indexOf(q); i >= 0 && i < first; i = hay.indexOf(q, i + q.length)) n++; setActive(n); reveal(first) }
  }
  const onFindKey = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (lineJump) {
        const line = Math.max(1, Math.min(lines, Number(lineJump[1])))
        const start = text.split('\n').slice(0, line - 1).join('\n').length + (line > 1 ? 1 : 0)
        ta.current.focus(); ta.current.setSelectionRange(start, start); reveal(null, line - 1)
      } else goto(cur + (e.shiftKey ? -1 : 1))
    } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setQuery(''); ta.current?.focus() }
  }
  const sync = () => {
    if (hl.current) { hl.current.scrollTop = ta.current.scrollTop; hl.current.scrollLeft = ta.current.scrollLeft }
    if (gutter.current) gutter.current.scrollTop = ta.current.scrollTop
  }
  const edit = (next, caret) => {
    setText(next)
    if (caret != null) requestAnimationFrame(() => ta.current?.setSelectionRange(caret, caret))
  }
  const togglePretty = (on) => {
    setPretty(on)
    try { localStorage.setItem(PRETTY_KEY, on ? '1' : '0') } catch { /* ignore */ }
    setText(on ? L.format(text) : L.minify(text))
  }
  const save = () => onSave(output())

  const onKeyDown = (e) => {
    const { selectionStart: s, selectionEnd: en } = e.target
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); find.current?.focus(); find.current?.select(); return }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); if (dirty) save(); return }
    if (e.key === 'Escape') { e.preventDefault(); onCancel(); return }
    if (e.key === 'Tab') {
      e.preventDefault()
      if (s === en && !e.shiftKey) return edit(text.slice(0, s) + '  ' + text.slice(en), s + 2)
      const start = text.lastIndexOf('\n', s - 1) + 1 // indent / outdent every selected line
      const next = text.slice(start, en).split('\n').map((l) => (e.shiftKey ? l.replace(/^ {1,2}/, '') : '  ' + l)).join('\n')
      setText(text.slice(0, start) + next + text.slice(en))
      requestAnimationFrame(() => ta.current?.setSelectionRange(start, start + next.length))
      return
    }
    if (e.key === 'Enter') { // keep indentation, indent one level after an opening bracket
      e.preventDefault()
      const indent = /^\s*/.exec(text.slice(text.lastIndexOf('\n', s - 1) + 1, s))[0]
      const opens = '{['.includes(text[s - 1] ?? '')
      const closes = en < text.length && '}]'.includes(text[en])
      const ins = '\n' + indent + (opens ? '  ' : '')
      if (opens && closes) { const tail = '\n' + indent; return edit(text.slice(0, s) + ins + tail + text.slice(en), s + ins.length) }
      return edit(text.slice(0, s) + ins + text.slice(en), s + ins.length)
    }
    if (s === en && L.pairs[e.key] && !e.metaKey && !e.ctrlKey) {
      if (e.key === '"' && text[s] === '"') { e.preventDefault(); ta.current.setSelectionRange(s + 1, s + 1); return } // type over the closing quote
      e.preventDefault()
      return edit(text.slice(0, s) + e.key + L.pairs[e.key] + text.slice(en), s + 1)
    }
    if ('}])'.includes(e.key) && s === en && text[s] === e.key) { e.preventDefault(); ta.current.setSelectionRange(s + 1, s + 1) }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="css-modal max-w-[900px] gap-0 p-0 sm:max-w-[900px]" aria-describedby="code-hint"
        onEscapeKeyDown={(e) => e.preventDefault()} onInteractOutside={(e) => dirty && e.preventDefault()}>
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle>Edit {L.label} <span className="css-col">{column}</span></DialogTitle>
          <DialogDescription id="code-hint">Tab indents · ⌘/Ctrl + F finds · ⌘/Ctrl + Enter saves · Esc cancels</DialogDescription>
        </DialogHeader>
        <div className="css-tools">
          {singleLine && (
            <ToggleGroup type="single" aria-label="View" value={pretty ? 'pretty' : 'raw'} onValueChange={(v) => v && togglePretty(v === 'pretty')}>
              <ToggleGroupItem value="pretty" title="Spread over several lines for reading">Pretty</ToggleGroupItem>
              <ToggleGroupItem value="raw" title="The value exactly as stored">Raw</ToggleGroupItem>
            </ToggleGroup>
          )}
          <Button variant="outline" size="sm" onClick={() => setText(L.format(text))} title="Re-indent the code">Format</Button>
          <Button variant="outline" size="sm" disabled={!dirty} onClick={() => setText(initial)}>Reset</Button>
          <span className={`css-status ${status.ok ? 'ok' : 'bad'}`} title={status.msg}>{status.msg}</span>
        </div>
        <div className="css-find">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <Input ref={find} type="text" className="h-8 flex-1" value={query} placeholder="Find in code · Enter = next · :42 = go to line" aria-label="Find in code"
            onChange={(e) => onQuery(e.target.value)} onKeyDown={onFindKey} />
          {query && (
            <span className={`find-count ${query && !lineJump && !matches.length ? 'none' : ''}`}>
              {lineJump ? `line ${lineJump[1]}` : matches.length ? `${cur + 1} / ${matches.length}` : 'no matches'}
            </span>
          )}
          <Button variant="ghost" size="icon-sm" disabled={matches.length < 2} onClick={() => goto(cur - 1)} aria-label="Previous match" title="Previous (Shift+Enter)"><ArrowUp /></Button>
          <Button variant="ghost" size="icon-sm" disabled={matches.length < 2} onClick={() => goto(cur + 1)} aria-label="Next match" title="Next (Enter)"><ArrowDown /></Button>
          {query && <Button variant="ghost" size="icon-sm" onClick={() => { setQuery(''); ta.current?.focus() }} aria-label="Clear search"><X /></Button>}
        </div>
        <div className="code">
          <div className="code-gutter" ref={gutter} aria-hidden="true" style={{ width: Math.max(2, String(lines).length) * 7.9 + 23 }}>
            {gutterText}
          </div>
          <div className="code-area">
            <pre className="code-hl" ref={hl} aria-hidden="true">{hlBlocks.map((h, i) => <span key={i} dangerouslySetInnerHTML={{ __html: h }} />)}</pre>
            <textarea ref={ta} className="code-input" value={text} spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap="off"
              onChange={(e) => setText(e.target.value)} onScroll={sync} onKeyDown={onKeyDown} aria-label={`${L.label} code`} />
          </div>
        </div>
        <div className="confirm-actions css-actions">
          <span className="muted small">
            {lines} line{lines === 1 ? '' : 's'} · {text.length} chars{asOneLine && ' · saved back as a single line, like the feed'}
          </span>
          <span className="spacer" />
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={save} disabled={!dirty}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
