import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppIcon } from './AppIcon';
import { ModalDialog } from './ModalDialog';

type DialogRequest =
  | {
      kind: 'alert';
      title: string;
      message: string;
      confirmLabel: string;
      resolve: () => void;
    }
  | {
      kind: 'confirm';
      title: string;
      message: string;
      confirmLabel: string;
      cancelLabel: string;
      danger?: boolean;
      resolve: (confirmed: boolean) => void;
    };

type UiFeedbackContextValue = {
  toast: (message: string) => void;
  alert: (title: string, message?: string, confirmLabel?: string) => Promise<void>;
  confirm: (options: {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
  }) => Promise<boolean>;
};

const UiFeedbackContext = createContext<UiFeedbackContextValue | null>(null);

export function UiFeedbackProvider({ children }: { children: ReactNode }) {
  const [toastMessage, setToastMessage] = useState('');
  const [dialog, setDialog] = useState<DialogRequest | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const toast = useCallback((message: string) => {
    setToastMessage(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
    }, 3200);
  }, []);

  const alert = useCallback(
    (title: string, message = '', confirmLabel = 'ĐÃ HIỂU') =>
      new Promise<void>((resolve) => {
        setDialog({
          kind: 'alert',
          title,
          message,
          confirmLabel,
          resolve,
        });
      }),
    []
  );

  const confirm = useCallback(
    (options: {
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      danger?: boolean;
    }) =>
      new Promise<boolean>((resolve) => {
        setDialog({
          kind: 'confirm',
          title: options.title,
          message: options.message,
          confirmLabel: options.confirmLabel || 'Xác nhận',
          cancelLabel: options.cancelLabel || 'Hủy',
          danger: options.danger,
          resolve,
        });
      }),
    []
  );

  const closeDialog = useCallback(
    (confirmed: boolean) => {
      if (!dialog) return;
      const current = dialog;
      setDialog(null);
      if (current.kind === 'alert') {
        current.resolve();
      } else {
        current.resolve(confirmed);
      }
    },
    [dialog]
  );

  return (
    <UiFeedbackContext.Provider value={{ toast, alert, confirm }}>
      {children}

      {toastMessage ? (
        <div className="qa-toast-region" role="status" aria-live="polite" aria-atomic="true">
          <div className="qa-toast">
            <span>{toastMessage}</span>
            <button
              type="button"
              onClick={() => setToastMessage('')}
              aria-label="Đóng thông báo"
              style={{
                background: 'transparent',
                border: 0,
                padding: 4,
                minWidth: 28,
                minHeight: 28,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--muted)',
              }}
            >
              <AppIcon name="close" size={16} />
            </button>
          </div>
        </div>
      ) : null}

      <ModalDialog
        open={Boolean(dialog)}
        title={dialog?.title}
        onClose={() => closeDialog(false)}
      >
        {dialog ? (
          <div style={{ display: 'grid', gap: 16 }}>
            {dialog.message ? (
              <p style={{ margin: 0, color: 'var(--muted)', lineHeight: 1.6, fontSize: 14 }}>
                {dialog.message}
              </p>
            ) : null}
            <div style={{ display: 'flex', gap: 10 }}>
              {dialog.kind === 'confirm' ? (
                <button
                  type="button"
                  className="qa-btn-secondary"
                  onClick={() => closeDialog(false)}
                >
                  {dialog.cancelLabel}
                </button>
              ) : null}
              <button
                type="button"
                className="qa-btn-primary"
                style={
                  dialog.kind === 'confirm' && dialog.danger
                    ? { background: '#ffb4ab', color: '#3b0907' }
                    : undefined
                }
                onClick={() => closeDialog(true)}
              >
                {dialog.confirmLabel}
              </button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </UiFeedbackContext.Provider>
  );
}

export function useUiFeedback() {
  const ctx = useContext(UiFeedbackContext);
  if (!ctx) {
    throw new Error('useUiFeedback must be used within UiFeedbackProvider');
  }
  return ctx;
}
