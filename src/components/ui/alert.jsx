import * as React from 'react'
import { cva } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const alertVariants = cva('relative w-full rounded-lg px-3 py-2.5 text-[13px]', {
  variants: { variant: { default: 'border bg-card text-card-foreground', destructive: 'bg-err-bg text-err', warning: 'bg-warn-bg text-warn', success: 'bg-ok-bg text-ok' } },
  defaultVariants: { variant: 'default' },
})

const Alert = ({ className, variant, ...props }) => <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />

export { Alert }
