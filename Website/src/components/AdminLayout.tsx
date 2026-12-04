import { useEffect, useId, useRef, type ReactNode } from 'react'

export function MetricCard({
  label,
  value,
  note,
  tone = 'lime',
}: {
  label: string
  value: string
  note: string
  tone?: string
}) {
  return (
    <article className={`metric-card ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </article>
  )
}

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const onCloseRef = useRef(onClose)
  const titleId = useId()

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.setAttribute('closedby', 'any')

    const handleClose = () => {
      dialog.returnValue = ''
      onCloseRef.current()
    }

    dialog.addEventListener('close', handleClose)

    let removeFallback: (() => void) | undefined
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (event: PointerEvent) => {
        const rect = dialog.getBoundingClientRect()
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        )
      }
      let pressedOutside = false
      const handlePointerDown = (event: PointerEvent) => {
        pressedOutside = isOutside(event)
      }
      const handlePointerUp = (event: PointerEvent) => {
        if (pressedOutside && isOutside(event)) dialog.close()
        pressedOutside = false
      }
      dialog.addEventListener('pointerdown', handlePointerDown)
      dialog.addEventListener('pointerup', handlePointerUp)
      removeFallback = () => {
        dialog.removeEventListener('pointerdown', handlePointerDown)
        dialog.removeEventListener('pointerup', handlePointerUp)
      }
    }

    if (!dialog.open && typeof dialog.showModal === 'function') {
      dialog.showModal()
    }

    return () => {
      dialog.removeEventListener('close', handleClose)
      removeFallback?.()
      if (dialog.open) dialog.close()
    }
  }, [])

  return (
    <dialog ref={dialogRef} className="modal" aria-labelledby={titleId}>
      <header>
        <h1 id={titleId}>{title}</h1>
        <button
          type="button"
          onClick={() => {
            if (dialogRef.current?.open) dialogRef.current.close()
            else onCloseRef.current()
          }}
          aria-label="Đóng"
        >
          ×
        </button>
      </header>
      {children}
    </dialog>
  )
}
