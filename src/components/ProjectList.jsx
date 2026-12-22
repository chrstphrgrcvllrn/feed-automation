import { useState } from 'react'
import { DocumentTextIcon, LanguageIcon, FolderIcon, FolderOpenIcon, DocumentDuplicateIcon as Copy, PencilIcon as Pencil, PlusIcon as Plus, TrashIcon as Trash2 } from '@heroicons/react/24/outline'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const ago = (t) => {
  const m = Math.round((Date.now() - t) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m} min ago`
  const h = Math.round(m / 60)
  return h < 24 ? `${h} h ago` : new Date(t).toLocaleDateString()
}

/** Sidebar list of saved projects: click to open, hover for rename / duplicate / delete. */
export default function ProjectList({ projects, currentId, onSwitch, onNew, onRename, onDuplicate, onDelete, nested }) {
  const [renaming, setRenaming] = useState(null) // { id, name }
  const [confirm, setConfirm] = useState(null) // project awaiting delete confirmation
  const finish = () => { if (renaming && renaming.name.trim()) onRename(renaming.id, renaming.name.trim()); setRenaming(null) }

  return (
    <section>
      <div className="side-head">
        <h2>Projects <Badge variant="count">{projects.length}</Badge></h2>
        <Button variant="outline" size="sm" onClick={onNew}><Plus /> New</Button>
      </div>
      <ul className="project-list side">
        {projects.map((p) => (
          <li key={p.id} className={p.id === currentId ? 'current' : ''}>
            {renaming?.id === p.id ? (
              <Input type="text" autoFocus maxLength={60} value={renaming.name} aria-label="Project name" className="m-1 h-8 flex-1"
                onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} onFocus={(e) => e.target.select()} onBlur={finish}
                onKeyDown={(e) => { if (e.key === 'Enter') finish(); else if (e.key === 'Escape') setRenaming(null) }} />
            ) : (
              <>
                <button className="project-open" aria-current={p.id === currentId} title={p.id === currentId ? 'Current project · double-click to rename' : 'Open this project'}
                  onClick={() => p.id !== currentId && onSwitch(p.id)} onDoubleClick={() => setRenaming({ id: p.id, name: p.name })}>
                  <span className="p-name">{p.id === currentId ? <FolderOpenIcon className="ft-icon" /> : <FolderIcon className="ft-icon" />}<span className="truncate">{p.name}</span></span>
                  <span className="muted small ft-meta">{p.id === currentId ? 'now' : ago(p.updated)}</span>
                </button>
                <span className="p-actions flex">
                  <Button variant="ghost" size="icon-sm" title="Rename" aria-label={`Rename ${p.name}`} onClick={() => setRenaming({ id: p.id, name: p.name })}><Pencil /></Button>
                  <Button variant="ghost" size="icon-sm" title="Duplicate" aria-label={`Duplicate ${p.name}`} onClick={() => onDuplicate(p.id)}><Copy /></Button>
                  <Button variant="ghost" size="icon-sm" className="hover:bg-err-bg hover:text-err" title="Delete" aria-label={`Delete ${p.name}`} onClick={() => setConfirm(p)}><Trash2 /></Button>
                </span>
              </>
            )}
            {p.id === currentId ? nested : (
              <ul className="loc-tree loc-list" aria-label={`${p.name} localizations`}>
                <li><button className="project-open loc-row" onClick={() => onSwitch(p.id, 'base')}><span className="p-name"><DocumentTextIcon className="ft-icon" /><span className="truncate">EN</span></span><span className="loc-meta muted">base</span></button></li>
                {(p.loc ?? []).map((l) => (
                  <li key={l.id}><button className="project-open loc-row" onClick={() => onSwitch(p.id, l.id)}><span className="p-name"><LanguageIcon className="ft-icon" /><span className="truncate">{l.name}</span></span></button></li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent className="sm:max-w-[420px]" showClose={false}>
          <div className="flex size-11 items-center justify-center rounded-xl bg-err-bg text-err"><Trash2 className="size-5" /></div>
          <DialogHeader>
            <DialogTitle className="break-words">Delete “{confirm?.name}”?</DialogTitle>
            <DialogDescription>
              Its uploaded files, mappings, edits and label-check settings will be permanently removed from this browser.
              {confirm?.id === currentId && ' This is the project you have open.'} This can’t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" autoFocus onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { const id = confirm.id; setConfirm(null); onDelete(id) }}>Delete project</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
