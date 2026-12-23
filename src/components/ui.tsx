import { useEffect, useRef, useState, type ReactNode } from 'react'

/** iOS segmented control with a sliding selection pill. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  const i = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div role="radiogroup" aria-label={label} className="relative grid rounded-[9px] bg-fill p-0.5" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))` }}>
      <span
        aria-hidden
        className="seg-pill absolute top-0.5 bottom-0.5 left-0.5 rounded-[7px] bg-surface shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)] dark:bg-[#636366]"
        style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${i * 100}%)` }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`relative z-10 min-h-8 truncate rounded-[7px] px-2 text-[13px] ${o.value === value ? 'font-semibold' : 'font-medium'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Round icon-only button; the label is for screen readers and the tooltip. */
export function IconButton({
  icon,
  label,
  onClick,
  variant = 'plain',
  danger,
  disabled,
  className = '',
}: {
  icon: IconName
  label: string
  onClick?: () => void
  variant?: 'plain' | 'filled' | 'tinted'
  danger?: boolean
  disabled?: boolean
  className?: string
}) {
  const look = danger ? 'text-danger' : { plain: 'text-accent', filled: 'bg-accent text-white', tinted: 'bg-fill text-accent' }[variant]
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className={`grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-35 ${className}`}>
      <span className={`grid size-9 place-items-center rounded-full ${look}`}>
        <Icon name={icon} className="size-[20px]" />
      </span>
    </button>
  )
}

/**
 * Native <dialog> as an iOS sheet. With `action`: ✕ left, ✓ right (save).
 * Without: a single ✓ right that closes (changes apply immediately).
 */
export function Sheet({
  onClose,
  title,
  action,
  children,
}: {
  onClose: () => void
  title: string
  action?: { label: string; onClick: () => void; disabled?: boolean }
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d || d.open) return
    d.showModal()
    // React's autoFocus fires before showModal, so focus the marked field afterwards.
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="flex max-h-[92dvh] flex-col">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center px-2 pt-2 pb-1">
          {action ? <IconButton icon="xmark" label="Abbrechen" variant="tinted" onClick={onClose} className="justify-self-start" /> : <span />}
          <h2 className="text-body font-semibold">{title}</h2>
          {action ? (
            <IconButton icon="check" label={action.label} variant="filled" onClick={action.onClick} disabled={action.disabled} className="justify-self-end" />
          ) : (
            <IconButton icon="check" label="Fertig" variant="tinted" onClick={onClose} className="justify-self-end" />
          )}
        </div>
        <div className="overflow-y-auto px-4 pt-2 pb-6">{children}</div>
      </div>
    </dialog>
  )
}

export interface ConfirmOptions {
  title: string
  message?: string
  confirmLabel: string
  danger?: boolean
}

/** Alert in the app's own design (replaces window.confirm): title, message, Abbrechen | action. */
function ConfirmDialog({ title, message, confirmLabel, danger, onDone }: ConfirmOptions & { onDone: (ok: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="alert"
      role="alertdialog"
      aria-labelledby="alert-title"
      aria-describedby={message ? 'alert-msg' : undefined}
      onCancel={(e) => {
        // React bubbles this to a surrounding Sheet, which would close too.
        e.stopPropagation()
        e.preventDefault()
        onDone(false)
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-5 pt-5 pb-4 text-center">
        <h2 id="alert-title" className="text-body font-semibold">
          {title}
        </h2>
        {message && (
          <p id="alert-msg" className="mt-1.5 text-sub leading-snug text-ink2">
            {message}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 border-t border-sep">
        <button type="button" autoFocus onClick={() => onDone(false)} className="min-h-12 border-r border-sep text-body text-accent active:bg-fill">
          Abbrechen
        </button>
        <button type="button" onClick={() => onDone(true)} className={`min-h-12 text-body font-semibold active:bg-fill ${danger ? 'text-danger' : 'text-accent'}`}>
          {confirmLabel}
        </button>
      </div>
    </dialog>
  )
}

/** `const [dialog, ask] = useConfirm()`; render `dialog`, then `if (await ask({...})) …`. */
export function useConfirm() {
  const [req, setReq] = useState<{ opts: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null)
  const ask = (opts: ConfirmOptions) => new Promise<boolean>((resolve) => setReq({ opts, resolve }))
  const dialog = req && (
    <ConfirmDialog
      {...req.opts}
      onDone={(ok) => {
        req.resolve(ok)
        setReq(null)
      }}
    />
  )
  return [dialog, ask] as const
}

/** Inset grouped list section. */
export function Group({ title, footer, children }: { title?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      {title && <h3 className="mb-1.5 px-4 text-foot text-ink2">{title}</h3>}
      <div className="overflow-hidden rounded-xl bg-surface [&>*:not(:last-child)>.row-in]:border-b [&>*:not(:last-child)>.row-in]:border-sep">{children}</div>
      {footer && <p className="mt-1.5 px-4 text-foot text-ink2">{footer}</p>}
    </section>
  )
}

/** One row in a Group; separator is inset like iOS. */
export function Row({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className="pl-4">
      <div className={`row-in flex min-h-11 items-center gap-3 py-2.5 pr-4 ${className}`}>{children}</div>
    </div>
  )
}

const paths = {
  plus: 'M12 5v14M5 12h14',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z',
  chevron: 'M9 5l7 7-7 7',
  down: 'M6 9l6 6 6-6',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z',
  xmark: 'M6 6l12 12M18 6L6 18',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  share: 'M12 15V3M8 7l4-4 4 4M5 11v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 11v5M12 7.5v.01',
  back: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  copy: 'M9 9h10v12H9zM5 15V3h10',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  pencil: 'M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',
  doc: 'M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5',
  print: 'M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z',
}
export type IconName = keyof typeof paths

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className} fill="none" stroke="currentColor" strokeWidth={name === 'gear' ? 1.6 : 2} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  )
}
