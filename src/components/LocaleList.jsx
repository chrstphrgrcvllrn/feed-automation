import { DocumentTextIcon, LanguageIcon, Cog6ToothIcon as Settings } from '@heroicons/react/24/outline'
import { Button } from '@/components/ui/button'

/** Branch of the current project in the sidebar tree: the base (EN) output and each localization. */
export default function LocaleList({ baseName, locales, joins, variant, onSwitch, onAdd, onEdit }) {
  return (
    <ul className="loc-tree loc-list" aria-label="Localizations">
        <li className={variant === 'base' ? 'current' : ''}>
          <button className="project-open loc-row" aria-current={variant === 'base'} onClick={() => onSwitch('base')} title={`EN · base matrix\n${baseName}`}>
            <span className="p-name"><DocumentTextIcon className="ft-icon" /><span className="truncate">EN</span></span>
            <span className="loc-meta muted">base</span>
          </button>
        </li>
        {locales.map((l) => {
          const j = joins[l.id]
          const full = j && j.matched === j.total
          const n = Object.values(l.localized ?? {}).reduce((a, c) => a + c.length, 0)
          return (
            <li key={l.id} className={variant === l.id ? 'current' : ''}>
              <button className="project-open loc-row" aria-current={variant === l.id} onClick={() => onSwitch(l.id)}
                title={`${l.name}${j ? `\n${j.matched}/${j.total} rows matched` : ''}\n${n} localized column${n === 1 ? '' : 's'}`}>
                <span className="p-name"><LanguageIcon className="ft-icon" /><span className="truncate">{l.name}</span></span>
                <span className={`loc-meta ${full ? 'muted' : 'loc-warn'}`}>{j ? `${j.matched}/${j.total}` : ''}</span>
              </button>
              <span className="p-actions show">
                <Button variant="ghost" size="icon-sm" title="Settings" aria-label={`Settings for ${l.name}`} onClick={() => onEdit(l.id)}>
                  <Settings />
                </Button>
              </span>
            </li>
          )
        })}
      <li className="loc-add">
        <Button variant="link" size="xs" onClick={onAdd} title="Fill chosen columns (copy, legal, image…) from another market’s matrix">+ Add localization</Button>
      </li>
    </ul>
  )
}
