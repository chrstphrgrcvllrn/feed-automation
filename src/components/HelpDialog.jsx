import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const Table = ({ head, rows, mark = [] }) => (
  <table className="help-table">
    <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>
      {rows.map((r, i) => (
        <tr key={i}>{r.map((c, j) => <td key={j} className={mark.includes(`${i}:${j}`) ? 'filled' : c === '' ? 'blank' : ''}>{c === '' ? '(blank)' : c}</td>)}</tr>
      ))}
    </tbody>
  </table>
)

/** One entry per topic. The ? beside each control shows just its own entry; the sidebar Help button shows them all. */
export const TOPICS = {
  feed: {
    title: 'Feed column',
    body: (
      <p>These are the columns of your feed template (the .xlsx you uploaded). Each one is a field in the file you will download. Your job here is to say where its value should come from. A green dot means it already has a source; a grey dot means it will be left as it is in the template.</p>
    ),
  },
  source: {
    title: 'Matrix source',
    body: (
      <p>Pick the matrix column whose values should go into this feed column. <b>Custom text…</b> lets you combine several columns instead: write a column name in curly brackets, like <code>{'{naming_phase}'}_{'{naming_iteration}'}</code>, or use <b>+ column</b> to insert one. A green ✓ means the column already has a source; a dashed box is still empty.</p>
    ),
  },
  fill: {
    title: 'Fill blanks',
    body: (
      <>
        <p>Sometimes the matrix types a value <b>once</b> for a set of related rows and leaves the rows below it empty. Turning <b>Fill blanks</b> on for a column copies that first value into the empty rows that follow, so every version gets it.</p>
        <p className="help-eg">Example: the headline is typed on the first row only.</p>
        <div className="help-pair">
          <div>
            <span className="help-tag off">Fill blanks off</span>
            <Table head={['Phase', 'Iteration', 'Headline']} rows={[['1', 'A', 'EMBRACE THE IMPOSSIBLE'], ['1', 'A', ''], ['1', 'A', ''], ['1', 'B', 'BUILT FOR ADVENTURE'], ['1', 'B', '']]} />
          </div>
          <div>
            <span className="help-tag on">Fill blanks on</span>
            <Table head={['Phase', 'Iteration', 'Headline']} mark={['1:2', '2:2', '4:2']}
              rows={[['1', 'A', 'EMBRACE THE IMPOSSIBLE'], ['1', 'A', 'EMBRACE THE IMPOSSIBLE'], ['1', 'A', 'EMBRACE THE IMPOSSIBLE'], ['1', 'B', 'BUILT FOR ADVENTURE'], ['1', 'B', 'BUILT FOR ADVENTURE']]} />
          </div>
        </div>
        <ul>
          <li><b>What is a group?</b> Rows that share the same <code>naming_phase</code> and <code>naming_iteration</code>. The app picks those two columns for you. A blank never picks up a value from a different group.</li>
          <li><b>Use it</b> for content typed once per group: headline, legal, image.</li>
          <li><b>Leave it off</b> for columns that should differ on every row: size, version name.</li>
          <li>The switch is greyed out until the column has a source, or when no group columns were found in the matrix.</li>
        </ul>
      </>
    ),
  },
  example: {
    title: 'Example',
    body: (
      <p>A preview of what this feed column will contain for the first row that has a value, using the source you chose. Use it to check you picked the right column before going to Preview.</p>
    ),
  },
  rows: {
    title: 'Rows',
    body: (
      <p><b>One per matrix row</b> creates a feed row for every matrix row. <b>Unique rows only</b> keeps just one row for each different result, so repeats are skipped.</p>
    ),
  },
  locales: {
    title: 'Localizations',
    body: (
      <p>A localization (for example de-DE) fills the columns you choose from another market’s matrix. Everything you don’t choose keeps reading from EN. Switch between EN and a localization in the sidebar under your project.</p>
    ),
  },
  locale: {
    title: 'Read from',
    body: (
      <p>Shown only while a localization is open. For each column choose <b>EN</b> to keep the English value, or the market name (for example <b>de-DE</b>) to read the value from that market’s matrix instead.</p>
    ),
  },
  check: {
    title: 'Label check',
    body: (
      <p>Write a label macro such as <code>{'{naming_campaignCode}'}_{'{naming_format}'}</code> and choose the matrix column that holds the real label. Each ticked row is marked <b>match</b>, <b>different</b> or <b>blank</b>, and differences are highlighted so you can spot the typo.</p>
    ),
  },
}

const ORDER = ['feed', 'source', 'fill', 'example', 'rows', 'locales', 'locale', 'check']

/** The small "?" beside a control: opens a popover with only that topic. */
export function HelpPopover({ topic, className = '' }) {
  const t = TOPICS[topic]
  if (!t) return null
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className={`help-q ${className}`} aria-label={`What does “${t.title}” mean?`} title={`What does “${t.title}” mean?`}>?</button>
      </PopoverTrigger>
      <PopoverContent align="start" className={`help-pop ${topic === 'fill' ? 'wide' : ''}`}>
        <h3>{t.title}</h3>
        <div className="help-pop-body">{t.body}</div>
      </PopoverContent>
    </Popover>
  )
}

/** Full guide (sidebar Help button): every topic, one after another. */
export default function HelpDialog({ open, onClose }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[640px] gap-0 p-0 sm:max-w-[640px]" aria-describedby="help-desc">
        <DialogHeader className="border-b px-6 py-5">
          <DialogTitle>Help</DialogTitle>
          <DialogDescription id="help-desc">What the options in Mapping mean, in plain words. You can also click the ? beside any option for just that topic.</DialogDescription>
        </DialogHeader>
        <div className="help-body">
          {ORDER.map((k) => (
            <section key={k} id={`help-${k}`}>
              <h3>{TOPICS[k].title}</h3>
              {TOPICS[k].body}
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
