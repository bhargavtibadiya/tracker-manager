// ============================================================================
// IMPORTS
// ============================================================================

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/utils/cn'

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

export interface DropdownItem {
  key: string
  label: string
  /** Leading icon, rendered at 14px in the muted tone. */
  icon?: ReactNode
  /** Small trailing note (e.g. the current value of a setting). */
  hint?: string
  disabled?: boolean
  /** Danger styling for destructive entries. */
  danger?: boolean
  onSelect?: () => void
}

export interface DropdownSeparator {
  type: 'separator'
  key: string
}

export type DropdownEntry = DropdownItem | DropdownSeparator

export interface DropdownProps {
  /** Content of the trigger button (usually an icon). */
  trigger: ReactNode
  items: DropdownEntry[]
  /** Accessible label for the trigger button. */
  ariaLabel: string
  /** Which edge of the trigger the menu aligns to. Defaults to 'right'. */
  align?: 'left' | 'right'
  disabled?: boolean
  triggerClassName?: string
  menuClassName?: string
}

// ============================================================================
// CONSTANTS
// ============================================================================

const TRIGGER_BASE_CLASS = cn(
  'inline-flex items-center justify-center w-7 h-7 rounded-editorial border-[1.5px]',
  'transition-colors duration-150',
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-editorial-primary focus-visible:outline-offset-2',
  'disabled:opacity-50 disabled:cursor-not-allowed',
)

const MENU_BASE_CLASS = cn(
  'absolute top-full mt-1.5 z-50 min-w-44 p-1',
  'rounded-editorial border-[1.5px] border-editorial-border bg-editorial-surface shadow-modal',
)

const ITEM_BASE_CLASS = cn(
  'w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-left',
  'font-body text-xs text-editorial-text-primary',
  'transition-colors duration-150',
  'hover:bg-editorial-secondary',
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-editorial-primary',
  'disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-transparent',
)

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

const isSeparator = (entry: DropdownEntry): entry is DropdownSeparator =>
  'type' in entry && entry.type === 'separator'

// ============================================================================
// MAIN COMPONENT
// ============================================================================

/**
 * Generic dropdown menu: an icon-button trigger that opens a small menu of
 * labelled entries. Closes on outside click, Escape, or after a selection.
 */
const Dropdown = ({
  trigger,
  items,
  ariaLabel,
  align = 'right',
  disabled = false,
  triggerClassName,
  menuClassName,
}: DropdownProps) => {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  const handleSelect = (entry: DropdownItem) => {
    if (entry.disabled) return
    setOpen(false)
    entry.onSelect?.()
  }

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          TRIGGER_BASE_CLASS,
          'border-editorial-border text-editorial-muted hover:bg-editorial-secondary hover:text-editorial-text-primary',
          triggerClassName,
        )}
      >
        {trigger}
      </button>

      {open && (
        <div
          role="menu"
          aria-label={ariaLabel}
          className={cn(MENU_BASE_CLASS, align === 'right' ? 'right-0' : 'left-0', menuClassName)}
        >
          {items.map((entry) =>
            isSeparator(entry) ? (
              <div
                key={entry.key}
                role="separator"
                className="my-1 border-t border-editorial-border"
              />
            ) : (
              <button
                key={entry.key}
                type="button"
                role="menuitem"
                disabled={entry.disabled}
                onClick={() => handleSelect(entry)}
                className={cn(ITEM_BASE_CLASS, entry.danger && 'text-editorial-error')}
              >
                {entry.icon && (
                  <span
                    className={cn(
                      'inline-flex shrink-0 items-center justify-center',
                      entry.danger ? 'text-editorial-error' : 'text-editorial-muted',
                    )}
                  >
                    {entry.icon}
                  </span>
                )}
                <span className="flex-1 truncate">{entry.label}</span>
                {entry.hint && (
                  <span className="shrink-0 font-body text-[10px] text-editorial-muted">
                    {entry.hint}
                  </span>
                )}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  )
}

export default Dropdown
