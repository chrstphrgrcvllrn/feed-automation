import * as React from 'react'
import { Tabs as TabsPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

const Tabs = TabsPrimitive.Root

/** Tab strip with a highlight pill that slides to whichever tab is active. */
const TabsList = ({ className, children, ...props }) => {
  const ref = React.useRef(null)
  const [pill, setPill] = React.useState(null)
  const [ready, setReady] = React.useState(false)

  React.useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const a = el.querySelector('[data-state="active"]')
      if (a) setPill({ left: a.offsetLeft, width: a.offsetWidth })
    }
    measure()
    const raf = requestAnimationFrame(() => setReady(true)) // no slide on the very first paint
    const mo = new MutationObserver(measure)
    mo.observe(el, { attributes: true, subtree: true, attributeFilter: ['data-state'] })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { cancelAnimationFrame(raf); mo.disconnect(); ro.disconnect() }
  }, [])

  return (
    <TabsPrimitive.List ref={ref} data-slot="tabs-list" className={cn('relative inline-flex w-fit items-center gap-1 rounded-lg bg-muted p-[3px] text-muted-foreground', className)} {...props}>
      {pill && (
        <span aria-hidden="true" className="tabs-pill" data-ready={ready}
          style={{ transform: `translateX(${pill.left}px)`, width: pill.width }} />
      )}
      {children}
    </TabsPrimitive.List>
  )
}
const TabsTrigger = ({ className, ...props }) => (
  <TabsPrimitive.Trigger data-slot="tabs-trigger"
    className={cn('relative z-10 inline-flex h-[30px] cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-3 text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=active]:text-foreground', className)} {...props} />
)

export { Tabs, TabsList, TabsTrigger }
