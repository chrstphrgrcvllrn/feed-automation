import * as React from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { XMarkIcon as X } from '@heroicons/react/24/outline'
import { cn } from '@/lib/utils'

const Dialog = DialogPrimitive.Root
const DialogTrigger = DialogPrimitive.Trigger
const DialogClose = DialogPrimitive.Close

function DialogContent({ className, children, showClose = true, ...props }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
      <DialogPrimitive.Content data-slot="dialog-content"
        className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-48px)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border bg-popover p-6 text-popover-foreground shadow-lg outline-none sm:max-w-lg', className)}
        {...props}>
        {children}
        {showClose && (
          <DialogPrimitive.Close className="absolute right-4 top-4 rounded-sm text-muted-foreground opacity-80 outline-none transition-opacity hover:opacity-100 focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <X className="size-4" /><span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

const DialogHeader = ({ className, ...props }) => <div className={cn('flex flex-col gap-1.5 text-left', className)} {...props} />
const DialogFooter = ({ className, ...props }) => <div className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)} {...props} />
const DialogTitle = ({ className, ...props }) => <DialogPrimitive.Title className={cn('text-lg font-semibold leading-none', className)} {...props} />
const DialogDescription = ({ className, ...props }) => <DialogPrimitive.Description className={cn('text-sm text-muted-foreground', className)} {...props} />

export { Dialog, DialogTrigger, DialogClose, DialogContent, DialogHeader, DialogFooter, DialogTitle, DialogDescription }
