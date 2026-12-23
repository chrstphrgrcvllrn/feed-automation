import { useEffect, useMemo, useRef, useState } from 'react'
import { readFeed, writeFeed } from './lib/xlsx.js'
import { readMatrix } from './lib/matrix.js'
import IcModal from './components/IcModal.jsx'
import { autoGroupColumns, buildOutputs, isActive, seedMappings } from './lib/mapping.js'
import DropZone from './components/DropZone.jsx'
import MappingTable from './components/MappingTable.jsx'
import ProjectList from './components/ProjectList.jsx'
import LocaleList from './components/LocaleList.jsx'
import LocaleModal from './components/LocaleModal.jsx'
import { joinRows } from './lib/locale.js'
import LabelCheck from './components/LabelCheck.jsx'
import HelpDialog from './components/HelpDialog.jsx'
import PreviewTable from './components/PreviewTable.jsx'
import { QuestionMarkCircleIcon as Help, SunIcon as Sun, MoonIcon as Moon, ArrowDownTrayIcon as Download, ChevronDoubleLeftIcon as PanelLeftClose, ChevronDoubleRightIcon as PanelLeftOpen, Squares2X2Icon } from '@heroicons/react/24/outline'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { TooltipProvider } from '@/components/ui/tooltip'

const SAVE_KEY = 'matrix-version-session' // legacy single-session key, migrated into "Project 1"
const IDX_KEY = 'matrix-version-projects'
const pKey = (id) => `matrix-version-project:${id}`
const newId = () => Math.random().toString(36).slice(2, 10)
const readIdx = () => { try { return JSON.parse(localStorage.getItem(IDX_KEY)) } catch { return null } }
const writeIdx = (idx) => localStorage.setItem(IDX_KEY, JSON.stringify(idx))
/** Fill in the sidebar outline (localization names) of saved projects that don't have one yet. */
const withOutlines = (projects) => {
  let changed = false
  const next = projects.map((p) => {
    if (p.loc) return p
    try { const d = JSON.parse(localStorage.getItem(pKey(p.id))); changed = true; return { ...p, loc: (d?.locales ?? []).map((l) => ({ id: l.id, name: l.name })) } } catch { return p }
  })
  if (changed) { const idx = readIdx(); if (idx) writeIdx({ ...idx, projects: next }) }
  return next
}
const toB64 = (buf) => {
  const b = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromB64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))

export default function App() {
  const [theme, setTheme] = useState(() => document.documentElement.getAttribute('data-theme') || 'light')
  const [feed, setFeed] = useState(null)
  const [matrix, setMatrix] = useState(null)
  const [icModal, setIcModal] = useState(null) // { file? } while the IC dialog is open
  const [mappings, setMappings] = useState({})
  const [groupColumns, setGroupColumns] = useState([])
  const [rowModes, setRowModes] = useState({})
  const [active, setActive] = useState(null)
  const [help, setHelp] = useState(false) // full help guide (sidebar button)
  const [view, setView] = useState('map')
  const [busy, setBusy] = useState(false)
  const [deleted, setDeleted] = useState({})
  const [colWidths, setColWidths] = useState({})
  const [frozenCols, setFrozenCols] = useState({})
  const [footSlot, setFootSlot] = useState(null) // the Preview view puts its row count in the bottom bar
  const [tags, setTags] = useState({}) // { sheet: { rowId: [tag] } } — notes on preview rows, not exported
  const [labelPattern, setLabelPattern] = useState('')
  const [labelTarget, setLabelTarget] = useState('')
  const [ops, setOps] = useState({}) // ordered append / edit operations per sheet
  const [sideOpen, setSideOpen] = useState(() => { try { return localStorage.getItem('matrix-version-sidebar') !== 'closed' } catch { return true } })
  useEffect(() => { try { localStorage.setItem('matrix-version-sidebar', sideOpen ? 'open' : 'closed') } catch { /* ignore */ } }, [sideOpen])
  useEffect(() => { // ⌘/Ctrl + B toggles the sidebar
    const key = (e) => { if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') { e.preventDefault(); setSideOpen((o) => !o) } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const [labelPicks, setLabelPicks] = useState({})
  const [labelOverrides, setLabelOverrides] = useState({})
  // localizations: extra matrices that override chosen columns. deleted / ops / label state are kept per variant
  const [locales, setLocales] = useState([]) // [{ id, name, matrix, keys, byOrder, localized: { sheet: [cols] } }]
  const [variant, setVariant] = useState('base') // 'base' (EN) or a locale id
  const [pendingVariant, setPendingVariant] = useState(null) // variant to show once another project has finished opening
  const [bags, setBags] = useState({}) // saved per-variant state of the variants not currently shown
  const [localeModal, setLocaleModal] = useState(null) // null | { id? }
  const feedBytes = useRef(null) // raw .xlsx kept so the session can be saved
  const skipSeed = useRef(null) // seed key whose mappings were restored from storage
  const [hydrated, setHydrated] = useState(false)
  const [saveNote, setSaveNote] = useState('')

  const [projects, setProjects] = useState([])
  const [currentId, setCurrentId] = useState(null)
  const seedKeyRef = useRef('')

  // put a saved project's data into state (null = empty project)
  const applyData = async (d) => {
    d = d ?? {}
    let f = null
    feedBytes.current = null
    try {
      f = d.feed ? await readFeed(new File([fromB64(d.feed.b64)], d.feed.name)) : null
      if (f) feedBytes.current = fromB64(d.feed.b64)
    } catch { f = null }
    const key = f && d.matrix ? `${f.fileName}|${d.matrix.fileName}` : ''
    skipSeed.current = key && key !== seedKeyRef.current ? key : null // the effect only fires when the key changes
    setFeed(f)
    setMatrix(d.matrix ?? null)
    setMappings(d.mappings ?? {})
    setGroupColumns(d.groupColumns ?? [])
    setRowModes(d.rowModes ?? {})
    setActive(d.active ?? null)
    setView(d.view ?? 'map')
    setDeleted(d.deleted ?? {})
    setColWidths(d.colWidths ?? {})
    setFrozenCols(d.frozenCols ?? {})
    setTags(d.tags ?? {})
    setLabelPattern(d.labelPattern ?? '')
    setLabelTarget(d.labelTarget ?? '')
    setLabelPicks(d.labelPicks ?? {})
    // sessions saved before appends/edits were merged: appends first, then edits
    setOps(d.ops ?? Object.fromEntries([...new Set([...Object.keys(d.appends ?? {}), ...Object.keys(d.edits ?? {})])].map((n) => [n, [
      ...(d.appends?.[n] ?? []).map((o) => ({ type: 'append', ...o })),
      ...Object.entries(d.edits?.[n] ?? {}).flatMap(([id, cols]) => Object.entries(cols).map(([column, value]) => ({ type: 'edit', id: Number(id), column, value }))),
    ]])))
    setLabelOverrides(d.labelOverrides ?? {})
    setLocales(d.locales ?? [])
    setVariant(d.variant ?? 'base')
    setBags(d.bags ?? {})
  }

  const snapshot = () => ({
    feed: feed && feedBytes.current ? { name: feed.fileName, b64: toB64(feedBytes.current) } : null,
    matrix, mappings, groupColumns, rowModes, active, view, deleted, colWidths, frozenCols, tags, labelPattern, labelTarget, labelPicks, labelOverrides, ops, locales, variant, bags,
  })

  // write the current project to storage; also bumps its "last saved" time
  const persist = () => {
    if (!currentId) return
    try {
      if (!readIdx()?.projects.some((p) => p.id === currentId)) return // deleted project: never resurrect it
      if (!feed && !matrix) localStorage.removeItem(pKey(currentId))
      else localStorage.setItem(pKey(currentId), JSON.stringify(snapshot()))
      const idx = readIdx()
      if (idx) writeIdx({ ...idx, projects: idx.projects.map((p) => (p.id === currentId ? { ...p, updated: Date.now(), loc: locales.map((l) => ({ id: l.id, name: l.name })) } : p)) })
      setSaveNote('')
    } catch { setSaveNote('Project too large to save in this browser'); toast.warning('Project too large to save in this browser', { id: 'save-too-large' }) }
  }

  // restore on load (migrating the old single session into "Project 1")
  useEffect(() => {
    ;(async () => {
      try {
        let idx = readIdx()
        if (!idx?.projects?.length) {
          const id = newId()
          idx = { current: id, projects: [{ id, name: 'Project 1', updated: Date.now() }] }
          const legacy = localStorage.getItem(SAVE_KEY)
          if (legacy) { localStorage.setItem(pKey(id), legacy); localStorage.removeItem(SAVE_KEY) }
          writeIdx(idx)
        }
        if (!idx.projects.some((p) => p.id === idx.current)) idx.current = idx.projects[0].id
        setProjects(withOutlines(idx.projects))
        setCurrentId(idx.current)
        const raw = localStorage.getItem(pKey(idx.current))
        await applyData(raw ? JSON.parse(raw) : null)
      } catch { /* corrupt or unavailable → start fresh */ }
      finally { setHydrated(true) }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // save the current project (debounced)
  useEffect(() => {
    if (!hydrated) return
    const t = setTimeout(persist, 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, currentId, feed, matrix, mappings, groupColumns, rowModes, active, view, deleted, colWidths, frozenCols, tags, labelPattern, labelTarget, labelPicks, labelOverrides, ops, locales, variant, bags])

  const refreshProjects = () => setProjects(withOutlines(readIdx()?.projects ?? []))
  const openProject = async (id, data) => {
    setHydrated(false) // pause autosave while state is swapped
    const idx = readIdx()
    if (idx) writeIdx({ ...idx, current: id })
    setCurrentId(id)
    refreshProjects()
    if (data === undefined) { const raw = localStorage.getItem(pKey(id)); data = raw ? JSON.parse(raw) : null }
    await applyData(data)
    setHydrated(true)
  }
  const switchProject = async (id, variantId) => { persist(); setPendingVariant(variantId ?? null); await openProject(id) }
  const createProject = async (name, data = null) => {
    persist()
    const idx = readIdx() ?? { projects: [] }
    const id = newId()
    const n = name ?? `Project ${idx.projects.length + 1}`
    writeIdx({ ...idx, projects: [...idx.projects, { id, name: n, updated: Date.now() }] })
    if (data) localStorage.setItem(pKey(id), data)
    await openProject(id, data ? JSON.parse(data) : null)
  }
  const renameProject = (id, name) => {
    const idx = readIdx()
    writeIdx({ ...idx, projects: idx.projects.map((p) => (p.id === id ? { ...p, name } : p)) })
    refreshProjects()
    toast.success(`Renamed to “${name}”`)
  }
  const duplicateProject = async (id) => {
    if (id === currentId) persist()
    const src = readIdx().projects.find((p) => p.id === id)
    await createProject(`${src.name} copy`, localStorage.getItem(pKey(id)))
    toast.success(`Duplicated “${src.name}”`)
  }
  const deleteProject = async (id) => {
    const idx = readIdx()
    toast.success(`Deleted “${idx.projects.find((p) => p.id === id)?.name ?? 'project'}”`)
    const rest = idx.projects.filter((p) => p.id !== id)
    localStorage.removeItem(pKey(id))
    writeIdx({ ...idx, projects: rest })
    if (id !== currentId) return refreshProjects()
    if (rest.length) await openProject([...rest].sort((a, b) => b.updated - a.updated)[0].id)
    else { writeIdx({ current: null, projects: [] }); await createProject('Project 1') }
  }

  // empties the current project (the project itself stays in the list)
  const clearSession = () => {
    feedBytes.current = null
    setFeed(null); setMatrix(null); setMappings({}); setGroupColumns([]); setRowModes({}); setActive(null); setView('map'); setDeleted({}); setColWidths({}); setFrozenCols({}); setLabelPattern(''); setLabelTarget(''); setLabelPicks({}); setLabelOverrides({}); setOps({}); setLocales([]); setVariant('base'); setBags({}); setSaveNote('')
    toast.success('Project cleared')
  }

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    try { localStorage.setItem('matrix-version-theme', theme) } catch { /* storage unavailable */ }
  }, [theme])

  // (re)seed once both files are present
  const ready = feed && matrix
  const seedKey = ready ? `${feed.fileName}|${matrix.fileName}` : ''
  seedKeyRef.current = seedKey
  useEffect(() => {
    if (!feed || !matrix) return
    if (skipSeed.current === seedKey) { skipSeed.current = null; return }
    setMappings(seedMappings(feed, matrix))
    setGroupColumns(autoGroupColumns(matrix.columns))
    setRowModes(Object.fromEntries(feed.sheets.map((s, i) => [s.name, i === 0 ? 'all' : 'unique'])))
    setActive(feed.sheets[0].name)
    setDeleted({})
    setLabelPicks({})
    setLabelOverrides({})
    setOps({})
    setLocales([]); setVariant('base'); setBags({}) // a new base matrix invalidates every localization
    setLabelTarget(matrix.columns.find((c) => /reporting\s*label/i.test(c)) ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey])

  const load = (loader, set) => async (file) => {
    try {
      if (loader === readFeed) feedBytes.current = new Uint8Array(await file.arrayBuffer())
      set(await loader(file))
      toast.success(`Loaded ${file.name}`)
    } catch (e) { toast.error(`Could not read ${file.name}`, { description: e.message }) }
  }

  const joins = useMemo(() => (matrix ? Object.fromEntries(locales.map((l) => [l.id, joinRows(matrix, l.matrix, l.keys, l.byOrder)])) : {}), [matrix, locales])
  const locale = variant === 'base' ? null : locales.find((l) => l.id === variant) ?? null
  const localeArg = useMemo(() => (locale && joins[locale.id] ? { rows: joins[locale.id].rows, columns: locale.matrix.columns, localized: locale.localized } : null), [locale, joins])
  // A localization inherits the EN edits / appends / deleted rows for every column it does NOT localize
  // (those columns still read EN, so their EN-side fixes must follow). Its own edits come last and win.
  const inherit = useMemo(() => {
    const base = locale && locale.inherit !== false ? bags.base : null
    if (!base) return { deleted: {}, ops: {}, nDeleted: {}, nOps: 0 }
    const dels = {}
    const inOps = {}
    let nOps = 0
    for (const [sh, list] of Object.entries(base.ops ?? {})) {
      const skip = locale.localized[sh] ?? []
      inOps[sh] = list.filter((o) => !skip.includes(o.column))
      nOps += inOps[sh].length
    }
    for (const [sh, ids] of Object.entries(base.deleted ?? {})) dels[sh] = ids
    return { deleted: dels, ops: inOps, nDeleted: Object.fromEntries(Object.entries(dels).map(([k, v]) => [k, v.length])), nOps }
  }, [locale, bags])
  const effDeleted = useMemo(() => {
    const out = { ...deleted }
    for (const [sh, ids] of Object.entries(inherit.deleted)) out[sh] = [...new Set([...ids, ...(deleted[sh] ?? [])])]
    return out
  }, [deleted, inherit])
  const effOps = useMemo(() => {
    const out = { ...ops }
    for (const [sh, list] of Object.entries(inherit.ops)) out[sh] = [...list, ...(ops[sh] ?? [])]
    return out
  }, [ops, inherit])
  const result = useMemo(
    () => (ready && Object.keys(mappings).length ? buildOutputs(feed, matrix, mappings, groupColumns, rowModes, effDeleted, effOps, localeArg) : null),
    [ready, feed, matrix, mappings, groupColumns, rowModes, effDeleted, effOps, localeArg],
  )
  // the label check reads the matrix of the variant being shown (locale rows aligned to the base rows)
  const checkMatrix = useMemo(() => {
    if (!locale || !joins[locale.id]) return matrix
    return { ...locale.matrix, rows: joins[locale.id].rows.map((r) => r ?? {}) }
  }, [locale, joins, matrix])

  const fresh = () => ({ deleted: {}, ops: {}, labelPicks: {}, labelOverrides: {} })
  const moveTo = (id, nextBags) => { // park the shown variant's state, load the target's
    const n = nextBags[id] ?? fresh()
    setDeleted(n.deleted); setOps(n.ops); setLabelPicks(n.labelPicks); setLabelOverrides(n.labelOverrides)
    setBags(nextBags); setVariant(id)
  }
  const parked = () => ({ ...bags, [variant]: { deleted, ops, labelPicks, labelOverrides } })
  const switchVariant = (id) => { if (id !== variant) moveTo(id, parked()) }
  useEffect(() => {
    if (!pendingVariant || !hydrated) return
    setPendingVariant(null)
    if (pendingVariant !== variant && (pendingVariant === 'base' || locales.some((l) => l.id === pendingVariant))) moveTo(pendingVariant, parked())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingVariant, hydrated])
  const saveLocale = (l) => {
    if (l.id) { setLocales((all) => all.map((x) => (x.id === l.id ? { ...x, ...l } : x))); setLocaleModal(null); toast.success(`Saved localization ${l.name}`); return }
    const id = newId()
    setLocales((all) => [...all, { ...l, id }])
    setLocaleModal(null)
    toast.success(`Added localization ${l.name}`)
    moveTo(id, parked())
  }
  const removeLocale = (id) => {
    toast.success(`Removed localization ${locales.find((x) => x.id === id)?.name ?? ''}`.trim())
    const rest = { ...parked() }
    delete rest[id]
    setLocales((all) => all.filter((x) => x.id !== id))
    setLocaleModal(null)
    if (variant === id) moveTo('base', rest); else setBags(rest)
  }
  const toggleLocalized = (sheetName, col) => setLocales((all) => all.map((l) => {
    if (l.id !== variant) return l
    const cur = l.localized[sheetName] ?? []
    const next = cur.includes(col) ? cur.filter((c) => c !== col) : [...cur, col]
    const localized = { ...l.localized, [sheetName]: next }
    if (!next.length) delete localized[sheetName]
    return { ...l, localized }
  }))

  const download = async () => {
    setBusy(true)
    try {
      const blob = await writeFeed(feed, result.out)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = feed.fileName.replace(/\.xlsx$/i, '').replace(/-template.*$/, '') + (locale ? `-${locale.name}` : '') + '-populated.xlsx'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
      toast.success('Feed downloaded', { description: a.download })
    } catch (e) {
      toast.error('Export failed', { description: e.message })
    } finally {
      setBusy(false)
    }
  }

  // every lookup tab (audience, campaign details, offer, brand, guide…) becomes a per-row picker:
  // one option per Version Name; tabs built from the matrix also carry the matrix values the option sets
  const lookups = useMemo(() => {
    if (!result || !feed) return []
    return feed.sheets.slice(1).flatMap((sh) => {
      const vn = sh.columns.findIndex((c) => c.name === 'Version Name')
      if (vn < 0) return []
      const map = mappings[sh.name] ?? {}
      const generated = result.report[sh.name]?.generated
      const cols = generated ? sh.columns.map((c, k) => ({ c, k })).filter(({ c }) => c.name !== 'Template' && map[c.name]?.mode === 'column') : []
      const options = new Map()
      for (const r of result.out[sh.name]) {
        if (r[vn] && !options.has(r[vn])) options.set(r[vn], Object.fromEntries(cols.map(({ c, k }) => [map[c.name].column, r[k]])))
      }
      if (!options.size) return []
      return [{ name: sh.name, label: sh.name.replace(/^./, (m) => m.toUpperCase()), options: [...options].map(([value, values]) => ({ value, values })) }]
    })
  }, [result, feed, mappings])

  const mainSheet = feed?.sheets[0]
  const vnCol = mainSheet?.columns.findIndex((c) => c.name === 'Version Name') ?? -1
  const uniqueVersions = result && vnCol >= 0 ? new Set(result.out[mainSheet.name].map((r) => r[vnCol])).size : null
  const sheet = feed?.sheets.find((s) => s.name === active)
  const setSheetMap = (name, next) => setMappings((m) => ({ ...m, [name]: next }))

  return (
    <TooltipProvider>
    <Toaster theme={theme} position="bottom-right" offset={{ bottom: 84, right: 24 }} closeButton />
    <div className="app">
      <div className={`layout ${sideOpen ? '' : 'side-collapsed'}`}>
        <aside className={`sidebar ${sideOpen ? '' : 'collapsed'}`} aria-label="Sidebar">
          <Button variant="ghost" size="icon-sm" className="side-toggle" onClick={() => setSideOpen((o) => !o)} aria-expanded={sideOpen}
            aria-label={sideOpen ? 'Collapse sidebar' : 'Expand sidebar'} title={`${sideOpen ? 'Collapse' : 'Expand'} sidebar (⌘/Ctrl + B)`}>
            {sideOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
          </Button>
          {!sideOpen && <span className="rail-label">{projects.find((p) => p.id === currentId)?.name ?? 'Projects'}</span>}
          <div className="side-body" hidden={!sideOpen}>
          <section>
            <h2><span className="step">1</span> Feed</h2>
            <DropZone label="Feed template" hint=".xlsx — defines the columns & sheets of the output" accept=".xlsx" file={feed?.fileName} loadedLabel="Feed"
              meta={feed && `${feed.sheets.length} sheets · ${feed.sheets[0].columns.length} columns on “${feed.sheets[0].name}”`}
              onFile={load(readFeed, setFeed)} />
          </section>
          <section>
            <h2><span className="step">2</span> Matrix</h2>
            <DropZone label="Matrix" hint=".csv — supplies the rows & content" accept=".csv,text/csv" file={matrix?.fileName} loadedLabel="Matrix"
              meta={matrix && `${matrix.rows.length} rows · ${matrix.columns.length - (matrix.ic?.columns.length ?? 0)} columns${matrix.skipped ? ` · ${matrix.skipped} repeated header row skipped` : ''}`}
              onFile={load(readMatrix, setMatrix)} />
          </section>
          <section>
            <h2><span className="step">3</span> IC image</h2>
            <DropZone label="IC image paths" hint=".csv / .xlsx — maps image names to their IC path" accept=".xlsx,.csv,text/csv" file={matrix?.ic?.fileName} loadedLabel="IC image"
              disabled={!ready} openLabel="Remap"
              meta={matrix?.ic && `${matrix.ic.table?.rows.length ?? '?'} names · ${matrix.ic.columns.length} image ${matrix.ic.columns.length === 1 ? 'column' : 'columns'} mapped`}
              onFile={(f) => setIcModal({ file: f })} onOpen={() => setIcModal({})} />
            {!ready && <p className="m-0 mt-1.5 text-xs text-muted-foreground">Load the feed and matrix first.</p>}
          </section>
          <ProjectList projects={projects} currentId={currentId} onSwitch={switchProject} onNew={() => createProject()}
            onRename={renameProject} onDuplicate={duplicateProject} onDelete={deleteProject}
            nested={ready && (
              <LocaleList baseName={matrix.fileName} locales={locales} joins={joins} variant={variant}
                onSwitch={switchVariant} onAdd={() => setLocaleModal({})} onEdit={(id) => setLocaleModal({ id })} />
            )} />
          {(feed || matrix) && (
            <div className="saved">
              <span className="muted small">{saveNote || `✓ Saved to “${projects.find((p) => p.id === currentId)?.name ?? 'project'}”`}</span>
              <Button variant="link" size="xs" onClick={clearSession}>Clear</Button>
            </div>
          )}
          </div>
          <Button variant="outline" size="sm" className="help-btn" onClick={() => setHelp(true)} aria-label="Help" title="Help">
            <Help />
            {sideOpen && 'Help'}
          </Button>
          <Button variant="outline" size="sm" className="theme-toggle" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Toggle theme" title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
            {theme === 'dark' ? <Sun /> : <Moon />}
            {sideOpen && (theme === 'dark' ? 'Light mode' : 'Dark mode')}
          </Button>
        </aside>

        <main className="panel">
          {!ready ? (
            <div className="empty">
              <div className="empty-art"><Squares2X2Icon className="size-7" /></div>
              <h2>Upload a feed and a matrix to start</h2>
              <p>Turn a campaign matrix (.csv) into a populated feed (.xlsx). Map each feed column to a matrix column or a custom {'{macro}'} value, add localizations from other markets’ matrices, check labels, then download the finished feed. Everything stays in your browser.</p>
              <ol className="empty-steps">
                <li><b>1</b> Upload the feed template and the matrix</li>
                <li><b>2</b> Map columns and build version names</li>
                <li><b>3</b> Preview, edit and check, then download</li>
              </ol>
            </div>
          ) : (
            sheet && (
              <>
                <div className="panel-header">
                  <Tabs value={active} onValueChange={setActive} className="min-w-0 overflow-x-auto">
                    <TabsList>
                      {feed.sheets.map((s) => <TabsTrigger key={s.name} value={s.name}>{s.name}</TabsTrigger>)}
                    </TabsList>
                  </Tabs>
                  <div className="header-actions">
                    <ToggleGroup className="view-switch" sliding type="single" value={view} onValueChange={(v) => v && setView(v)} aria-label="View">
                      <ToggleGroupItem value="map">Mapping</ToggleGroupItem>
                      <ToggleGroupItem value="preview">Preview</ToggleGroupItem>
                      <ToggleGroupItem value="check">Label check</ToggleGroupItem>
                    </ToggleGroup>
                  </div>
                </div>

                <div>
                {view === 'check' ? (
                  <LabelCheck matrix={checkMatrix} sheet={sheet} rows={result?.out[sheet.name] ?? []} ids={result?.ids[sheet.name] ?? []}
                    generated={!!result?.report[sheet.name]?.generated} pattern={labelPattern} onPattern={setLabelPattern}
                    target={labelTarget} onTarget={setLabelTarget} picks={labelPicks[sheet.name]}
                    onPicks={(list) => setLabelPicks((all) => ({ ...all, [sheet.name]: list }))}
                    lookups={lookups.filter((l) => l.name !== sheet.name)}
                    overrides={labelOverrides[sheet.name] ?? {}}
                    widths={colWidths[sheet.name]}
                    onWidth={(col, px) => setColWidths((all) => {
                      const cur = { ...(all[sheet.name] ?? {}) }
                      if (px == null) delete cur[col]; else cur[col] = px
                      return { ...all, [sheet.name]: cur }
                    })}
                    onOverride={(rowIds, lk, value) => setLabelOverrides((all) => {
                      const cur = { ...(all[sheet.name] ?? {}) }
                      for (const id of rowIds) {
                        const row = { ...(cur[id] ?? {}) }
                        if (value == null) delete row[lk]; else row[lk] = value
                        if (Object.keys(row).length) cur[id] = row; else delete cur[id]
                      }
                      return { ...all, [sheet.name]: cur }
                    })} />
                ) : view === 'map' ? (
                  <MappingTable sheet={sheet} matrix={matrix} map={mappings[sheet.name] ?? {}} onChange={(n) => setSheetMap(sheet.name, n)}
                    rowMode={rowModes[sheet.name] ?? 'all'} onRowMode={(v) => setRowModes((r) => ({ ...r, [sheet.name]: v }))}
                    generated={result?.report[sheet.name]?.generated} groupColumns={groupColumns}
                    locale={locale} localized={locale?.localized[sheet.name] ?? []} onToggleLoc={(col) => toggleLocalized(sheet.name, col)} />
                ) : (
                  <PreviewTable sheet={sheet} rows={result?.out[sheet.name] ?? []} ids={result?.ids[sheet.name] ?? []}
                    ownEdits={(ops[sheet.name] ?? []).filter((o) => o.type === 'edit').length} inheritedDeleted={inherit.nDeleted[sheet.name] ?? 0}
                    localeName={locale?.name ?? ''} localCols={locale?.localized[sheet.name] ?? []} flags={result?.flags?.[sheet.name] ?? {}}
                    generated={result?.report[sheet.name]?.generated} deletedCount={result?.report[sheet.name]?.deleted ?? 0}
                    onDelete={(list) => setDeleted((d) => ({ ...d, [sheet.name]: [...(d[sheet.name] ?? []), ...list] }))}
                    frozen={frozenCols[sheet.name] ?? []}
                    tags={tags[sheet.name] ?? {}} footSlot={footSlot}
                    onTags={(id, list) => setTags((all) => { const cur = { ...(all[sheet.name] ?? {}) }; if (list.length) cur[id] = list; else delete cur[id]; return { ...all, [sheet.name]: cur } })}
                    // like Excel's "freeze panes": freezing a column also freezes every column to its left
                    onFreeze={(col) => setFrozenCols((all) => {
                      const names = sheet.columns.map((c) => c.name)
                      const at = names.indexOf(col)
                      const cur = all[sheet.name] ?? []
                      return { ...all, [sheet.name]: cur.includes(col) ? names.slice(0, at).filter((n) => cur.includes(n)) : names.slice(0, at + 1) }
                    })}
                    edited={result?.edited[sheet.name] ?? {}}
                    onEdit={(id, col, value) => setOps((all) => {
                      // a newer edit of the same cell replaces the older one; the edit goes last so it is applied last
                      const cur = (all[sheet.name] ?? []).filter((o) => !(o.type === 'edit' && o.id === id && o.column === col))
                      return { ...all, [sheet.name]: value == null ? cur : [...cur, { type: 'edit', id, column: col, value }] }
                    })}
                    onResetEdits={() => setOps((all) => ({ ...all, [sheet.name]: (all[sheet.name] ?? []).filter((o) => o.type !== 'edit') }))}
                    appends={(ops[sheet.name] ?? []).filter((o) => o.type === 'append')}
                    onAppend={(op) => setOps((all) => ({ ...all, [sheet.name]: [...(all[sheet.name] ?? []), { type: 'append', ...op }] }))}
                    onRemoveAppend={(k) => setOps((all) => {
                      let n = -1
                      return { ...all, [sheet.name]: (all[sheet.name] ?? []).filter((o) => o.type !== 'append' || ++n !== k) }
                    })}
                    widths={colWidths[sheet.name]}
                    onWidth={(col, px) => setColWidths((all) => {
                      const cur = { ...(all[sheet.name] ?? {}) }
                      if (px == null) delete cur[col]; else cur[col] = px
                      return { ...all, [sheet.name]: cur }
                    })}
                    onUndoDelete={(list) => setDeleted((d) => ({ ...d, [sheet.name]: (d[sheet.name] ?? []).filter((id) => !list.includes(id)) }))}
                    onRestore={() => setDeleted((d) => ({ ...d, [sheet.name]: [] }))} />
                )}
                </div>

                <div className="actionbar">
                  {view === 'preview' ? <span className="foot-slot" ref={setFootSlot} /> : (
                    <span className="muted">
                      {feed.sheets.filter((s) => result?.report[s.name]?.generated).length} of {feed.sheets.length} sheets populated ·{' '}
                      {result?.report[feed.sheets[0].name]?.count ?? 0} rows on “{feed.sheets[0].name}”{uniqueVersions != null && ` (${uniqueVersions} unique versions)`}
                    </span>
                  )}
                  <Button onClick={download} disabled={busy || !Object.values(mappings).some((m) => Object.values(m).some(isActive))}>
                    <Download /> {busy ? 'Building…' : 'Download feed (.xlsx)'}
                  </Button>
                </div>
              </>
            )
          )}
        </main>
      </div>
      {icModal && ready && (
        <IcModal feed={feed} matrix={matrix} mappings={mappings} initialFile={icModal.file} onClose={() => setIcModal(null)}
          onApply={(m, mp, info) => { setMatrix(m); setMappings(mp); setIcModal(null); toast.success(`Mapped ${info.mapped} image ${info.mapped === 1 ? 'column' : 'columns'} to the IC image paths`) }} />
      )}
      <HelpDialog open={help} onClose={() => setHelp(false)} />
      {localeModal && ready && (
        <LocaleModal feed={feed} matrix={matrix} mappings={mappings} groupColumns={groupColumns}
          initial={localeModal.id ? locales.find((l) => l.id === localeModal.id) : null}
          takenNames={['EN', ...locales.filter((l) => l.id !== localeModal.id).map((l) => l.name)]}
          onSave={saveLocale} onRemove={removeLocale} onClose={() => setLocaleModal(null)} />
      )}
    </div>
    </TooltipProvider>
  )
}
