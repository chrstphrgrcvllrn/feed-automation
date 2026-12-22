import { Toaster as Sonner } from 'sonner'

/** shadcn's Sonner toaster, themed with the app's CSS variables. */
const Toaster = (props) => (
  <Sonner
    className="toaster group"
    style={{ '--normal-bg': 'var(--popover)', '--normal-text': 'var(--popover-foreground)', '--normal-border': 'var(--border)', '--border-radius': 'var(--radius)' }}
    toastOptions={{ classNames: { description: '!text-muted-foreground' } }}
    {...props}
  />
)

export { Toaster }
