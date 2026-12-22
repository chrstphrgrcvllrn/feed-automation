import { useState } from 'react'
import { shortName } from '../lib/matrix.js'
import { expand, resolveToken, tokensIn, unknownTokens } from '../lib/mapping.js'
import Select from './Select.jsx'
import { HelpPopover } from './HelpDialog.jsx'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Label } from '@/components/ui/label'

const CUSTOM = '__custom__'

/** Column header with a small ? (its own popover) kept on the same line as the label. */
const HeadCell = ({ topic, children }) => (
  <span className="head-cell">{children}<HelpPopover topic={topic} /></span>
)

export default function MappingTable({ sheet, matrix, map, onChange, rowMode, onRowMode, generated, groupColumns, locale, localized = [], onToggleLoc }) {
  const [onlyMapped, setOnlyMapped] = useState(false)
  const sample = (m) => {
    const row = matrix.rows.find((r) => (m.mode === 'column' ? r[m.column] : tokensIn(m.text ?? '').some((t) => r[resolveToken(matrix.columns, t)])))
    if (!row) return ''
    return m.mode === 'column' ? row[m.column] : expand(matrix.columns, m.text, row)
  }
  const set = (name, m) => {
    const next = { ...map }
    if (!m || m.mode === 'none') delete next[name]
    else next[name] = m
    onChange(next)
  }
  const mappedCount = sheet.columns.filter((c) => map[c.name]).length

  return (
    <div className="mapping">
      <div className="sheet-bar">
        <div>
          <strong>{sheet.name}</strong>{' '}
          <span className="muted">{mappedCount} of {sheet.columns.length} columns mapped</span>
          {!generated && <span className="note">Nothing mapped — this sheet is exported unchanged.</span>}
        </div>
        <div className="sheet-tools">
        {mappedCount > 0 && mappedCount < sheet.columns.length && (
          <Button variant={onlyMapped ? 'secondary' : 'outline'} size="sm" onClick={() => setOnlyMapped((v) => !v)}>
            {onlyMapped ? `Show ${sheet.columns.length - mappedCount} unmapped` : 'Hide unmapped'}
          </Button>
        )}
        <Label className="inline">
          Rows <HelpPopover topic="rows" />
          <Select className="w-[200px]" value={rowMode} onChange={(e) => onRowMode(e.target.value)}>
            <option value="all">One per matrix row</option>
            <option value="unique">Unique rows only</option>
          </Select>
        </Label>
        </div>
      </div>

      {locale && <p className="loc-banner">Localization <b>{locale.name}</b>: columns set to <b>{locale.name}</b> read from the {locale.name} matrix, the rest from EN. Change it per column below.</p>}
      <div className={`map-head ${locale ? 'with-loc' : ''}`}>
        <HeadCell topic="feed">Feed column</HeadCell>
        <HeadCell topic="source">Matrix source</HeadCell>
        <HeadCell topic="fill">Fill blanks</HeadCell>
        {locale && <HeadCell topic="locale">Read from</HeadCell>}
        <HeadCell topic="example">Example</HeadCell>
      </div>
      {sheet.columns.filter((c) => !onlyMapped || map[c.name]).map((c) => {
        const m = map[c.name]
        const value = !m ? '' : m.mode === 'column' ? m.column : CUSTOM
        return (
          <div className={`map-row ${m ? 'mapped' : ''} ${locale ? 'with-loc' : ''}`} key={c.name}>
            <div className="feed-col" title={c.name}>
              <span className="dot" />{c.name}
            </div>
            <div className="source">
              <Select
                value={value}
                onChange={(e) => {
                  const v = e.target.value
                  if (!v) set(c.name, null)
                  else if (v === CUSTOM) set(c.name, { mode: 'custom', text: m?.text ?? '', fill: m?.fill ?? false })
                  else set(c.name, { mode: 'column', column: v, fill: m?.fill ?? false })
                }}
              >
                <option value="">— not mapped —</option>
                <optgroup label="Matrix columns">
                  {matrix.columns.map((k) => <option key={k} value={k}>{shortName(k)}</option>)}
                </optgroup>
                <option value={CUSTOM}>✎ Custom text…</option>
              </Select>
              {m?.mode === 'custom' && (
                <div className="custom">
                  <Textarea
                    rows={3} spellCheck={false} className="font-mono text-[13px]"
                    value={m.text} placeholder="Macro, e.g. {naming_phase}_{naming_iteration}_{naming_adVersion}"
                    onChange={(e) => set(c.name, { ...m, text: e.target.value })}
                  />
                  <Select value="" aria-label="Insert column" onChange={(e) => e.target.value && set(c.name, { ...m, text: `${m.text}{${e.target.value}}` })}>
                    <option value="">+ column</option>
                    {matrix.columns.map((k) => <option key={k} value={k}>{shortName(k)}</option>)}
                  </Select>
                </div>
              )}
              {m?.mode === 'custom' && unknownTokens(matrix.columns, m.text).length > 0 && (
                <span className="bad-token">Unknown column: {unknownTokens(matrix.columns, m.text).map((t) => `{${t}}`).join(' ')}</span>
              )}
            </div>
            <span title={groupColumns.length ? 'Copy the first non-blank value to the rest of the group' : 'No group columns detected in the matrix'}>
              <Switch aria-label={`Fill blanks for ${c.name}`} checked={!!m?.fill} disabled={!m || !groupColumns.length} onCheckedChange={(v) => set(c.name, { ...m, fill: v })} />
            </span>
            {locale && (
              <ToggleGroup type="single" aria-label={`Read ${c.name} from`} value={localized.includes(c.name) ? 'loc' : 'en'} disabled={!m}
                onValueChange={(v) => v && (v === 'loc') !== localized.includes(c.name) && onToggleLoc(c.name)}>
                <ToggleGroupItem value="en">EN</ToggleGroupItem>
                <ToggleGroupItem value="loc" className="data-[state=on]:bg-primary data-[state=on]:text-primary-foreground" title={`Read from the ${locale.name} matrix`}>{locale.name.length > 5 ? locale.name.slice(0, 5) : locale.name}</ToggleGroupItem>
              </ToggleGroup>
            )}
            <div className="example" title={m ? sample(m) : ''}>{m ? sample(m) : ''}</div>
          </div>
        )
      })}
    </div>
  )
}
