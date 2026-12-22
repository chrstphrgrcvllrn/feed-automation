import * as React from 'react'
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

/** Measures the active item and returns the box a sliding highlight should occupy. */
function useSlidingPill(ref, enabled) {
  const [pill, setPill] = React.useState(null)
  const [ready, setReady] = React.useState(false)
  React.useLayoutEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    const measure = () => {
      const a = el.querySelector('[data-state="on"]')
      setPill(a ? { left: a.offsetLeft, top: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight } : null)
    }
    measure()
    const raf = requestAnimationFrame(() => setReady(true)) // no slide on the first paint
    const mo = new MutationObserver(measure)
    mo.observe(el, { attributes: true, subtree: true, attributeFilter: ['data-state'] })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { cancelAnimationFrame(raf); mo.disconnect(); ro.disconnect() }
  }, [ref, enabled])
  return { pill, ready }
}

/** `sliding`: the selected highlight is one pill that glides between items instead of switching on/off. */
const ToggleGroup = ({ className, sliding = false, children, ...props }) => {
  const ref = React.useRef(null)
  const { pill, ready } = useSlidingPill(ref, sliding)
  return (
    <ToggleGroupPrimitive.Root ref={ref} data-sliding={sliding || undefined}
      className={cn('relative inline-flex w-max overflow-hidden rounded-md border bg-background shadow-xs', className)} {...props}>
      {sliding && pill && (
        <span aria-hidden="true" className="seg-pill" data-ready={ready}
          style={{ transform: `translate(${pill.left}px, ${pill.top}px)`, width: pill.width, height: pill.height }} />
      )}
      {children}
    </ToggleGroupPrimitive.Root>
  )
}
const ToggleGroupItem = ({ className, ...props }) => (
  <ToggleGroupPrimitive.Item
    className={cn('relative z-10 cursor-pointer px-2.5 py-1 text-xs font-bold text-muted-foreground outline-none transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-40 data-[state=on]:bg-foreground data-[state=on]:text-background', className)} {...props} />
)

export { ToggleGroup, ToggleGroupItem }
