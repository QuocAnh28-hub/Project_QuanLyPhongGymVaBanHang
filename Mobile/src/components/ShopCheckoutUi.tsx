import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from './AppIcon';

export function ShopPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const navigate = useNavigate();

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0f1213' }}>
      <div style={{ width: '100%', maxWidth: 540, margin: '0 auto' }}>
        <header className="qa-sub-header" style={{ padding: '8px 12px' }}>
          <button
            type="button"
            className="qa-icon-btn"
            aria-label="Quay lại"
            onClick={() => {
              if (window.history.length > 1) navigate(-1);
              else navigate('/product', { replace: true });
            }}
          >
            <AppIcon name="arrow-left" size={18} color="#d9ff00" />
          </button>
          <h1
            style={{
              margin: 0,
              fontSize: 17,
              fontWeight: 800,
              color: '#eff5e8',
              fontFamily: 'var(--font-display)',
            }}
          >
            {title}
          </h1>
          <button
            type="button"
            className="qa-icon-btn"
            aria-label="Đơn hàng của tôi"
            onClick={() => navigate('/orders')}
          >
            <AppIcon name="calendar" size={18} color="#d9ff00" />
          </button>
        </header>
        <main
          style={{
            padding: '8px 16px 36px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export function ShopButton({
  title,
  onPress,
  disabled = false,
  secondary = false,
  choice = false,
  type = 'button',
}: {
  title: string;
  onPress?: () => void;
  disabled?: boolean;
  secondary?: boolean;
  choice?: boolean;
  type?: 'button' | 'submit';
}) {
  const className = choice
    ? 'qa-btn-choice'
    : secondary
      ? 'qa-btn-secondary'
      : 'qa-btn-primary';

  return (
    <button
      type={type}
      className={className}
      disabled={disabled}
      onClick={onPress}
      data-selected={choice && !secondary ? 'true' : undefined}
      aria-pressed={choice ? !secondary : undefined}
    >
      {choice ? `${!secondary ? '●' : '○'}  ${title}` : title}
    </button>
  );
}

type ShopFieldProps =
  | ({ label: string; multiline?: false } & InputHTMLAttributes<HTMLInputElement>)
  | ({ label: string; multiline: true } & TextareaHTMLAttributes<HTMLTextAreaElement>);

export function ShopField(props: ShopFieldProps) {
  const id = useId();
  const { label } = props;

  if (props.multiline) {
    const { multiline: _multiline, label: _label, style, ...textareaProps } = props;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label htmlFor={id} style={{ color: '#a6b0a0', fontSize: 13, lineHeight: 1.5 }}>
          {label}
        </label>
        <textarea
          {...textareaProps}
          id={id}
          rows={3}
          className="qa-input-standalone"
          style={{ resize: 'vertical', ...(style || {}) }}
        />
      </div>
    );
  }

  const { multiline: _multiline, label: _label, ...inputProps } = props;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label htmlFor={id} style={{ color: '#a6b0a0', fontSize: 13, lineHeight: 1.5 }}>
        {label}
      </label>
      <input {...inputProps} id={id} className="qa-input-standalone" />
    </div>
  );
}

export function ShopRow({ label, value }: { label: string; value: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <span style={{ color: '#a6b0a0', fontSize: 13, flex: 1 }}>{label}</span>
      <span
        style={{
          color: '#eff5e8',
          fontSize: 14,
          fontWeight: 600,
          flex: 1,
          textAlign: 'right',
        }}
      >
        {value}
      </span>
    </div>
  );
}
