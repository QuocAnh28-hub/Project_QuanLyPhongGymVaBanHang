import { useEffect, useId, useRef, type ReactNode } from 'react';
import { AppIcon } from './AppIcon';

export function ModalDialog({
  open,
  title,
  onClose,
  dismissible = true,
  children,
}: {
  open: boolean;
  title?: string;
  onClose: () => void;
  dismissible?: boolean;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.returnValue = '';
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (!open && dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      className="qa-dialog"
      aria-labelledby={title ? titleId : undefined}
      onCancel={(event) => {
        if (!dismissible) {
          event.preventDefault();
          return;
        }
        onClose();
      }}
      onClose={() => {
        const dialog = dialogRef.current;
        if (dialog) dialog.returnValue = '';
        if (open) onClose();
      }}
      onClick={(event) => {
        if (!dismissible) return;
        const dialog = dialogRef.current;
        if (!dialog || event.target !== dialog) return;
        const rect = dialog.getBoundingClientRect();
        const outside =
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom;
        if (outside) onClose();
      }}
    >
      <div data-dialog-surface="true">
        {title ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 12,
            }}
          >
            <h2 id={titleId} className="qa-h2">
              {title}
            </h2>
            {dismissible ? (
              <button
                type="button"
                className="qa-icon-btn"
                onClick={onClose}
                aria-label="Đóng hộp thoại"
                style={{ minWidth: 36, minHeight: 36 }}
              >
                <AppIcon name="close" size={18} />
              </button>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </dialog>
  );
}
