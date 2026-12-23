import { useRef, useState } from 'react'
import { TableCellsIcon as FileSpreadsheet, ArrowUpTrayIcon as Upload } from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'

export default function DropZone({ label, hint, accept, file, meta, onFile, loadedLabel, onOpen, openLabel = 'Open', disabled }) {
  const input = useRef(null)
  const [over, setOver] = useState(false)
  const pick = (f) => f && !disabled && onFile(f)
  // with onOpen, a loaded card opens something (e.g. a remap dialog) and "Replace file" becomes its own action
  const activate = () => { if (disabled) return; if (file && onOpen) onOpen(); else input.current.click() }
  return (
    <div
      className={cn(
        'flex cursor-pointer flex-col gap-1 rounded-xl border-[1.5px] border-dashed bg-card px-4 py-[18px] text-card-foreground outline-none transition-colors hover:border-primary hover:bg-accent focus-visible:border-primary focus-visible:ring-[3px] focus-visible:ring-ring/50',
        over && 'border-primary bg-accent', file && 'border-solid bg-accent/50', disabled && 'pointer-events-none opacity-55',
      )}
      role="button" tabIndex={0}
      onClick={activate} aria-disabled={disabled || undefined}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && activate()}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]) }}
    >
      <input ref={input} type="file" accept={accept} hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = '' }} />
      {file ? (
        <>
          <strong className="flex items-center gap-2 text-sm"><FileSpreadsheet className="size-4 shrink-0 text-[var(--ok)]" /><span className="truncate uppercase tracking-wide" title={file}>{loadedLabel ?? file}</span></strong>
          <span className="text-xs text-muted-foreground">{meta}</span>
          {onOpen ? (
            <span className="flex items-center gap-3 text-xs font-semibold text-primary">
              <span>{openLabel}</span>
              <button type="button" className="cursor-pointer font-semibold text-muted-foreground hover:text-primary" onClick={(e) => { e.stopPropagation(); input.current.click() }}>Replace file</button>
            </span>
          ) : <span className="text-xs font-semibold text-primary">Replace file</span>}
        </>
      ) : (
        <>
          <strong className="flex items-center gap-2 text-sm"><Upload className="size-4 shrink-0 text-[var(--blue)]" />{label}</strong>
          <span className="text-xs text-muted-foreground">{hint}</span>
          <span className="text-xs font-semibold text-primary">Drop a file or click to browse</span>
        </>
      )}
    </div>
  )
}
