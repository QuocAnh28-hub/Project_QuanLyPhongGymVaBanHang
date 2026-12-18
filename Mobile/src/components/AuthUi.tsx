import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthColors as C } from '@/constants/theme';
import { AppIcon } from './AppIcon';

export function AuthScreen({
  children,
  showHeader = true,
}: {
  children: ReactNode;
  showHeader?: boolean;
}) {
  return (
    <div style={{ minHeight: '100dvh', backgroundColor: C.background }}>
      <main
        style={{
          width: '100%',
          maxWidth: 540,
          margin: '0 auto',
          padding: '0 20px 48px',
        }}
      >
        {showHeader ? <AuthHeader /> : null}
        {children}
      </main>
    </div>
  );
}

export function AuthHeader() {
  const navigate = useNavigate();
  return (
    <header
      style={{
        height: 72,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 12,
      }}
    >
      <button
        type="button"
        aria-label="Quay lại"
        onClick={() => {
          if (window.history.length > 1) navigate(-1);
          else navigate('/', { replace: true });
        }}
        className="qa-icon-btn"
      >
        <AppIcon name="arrow-back" size={22} color={C.text} />
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <span
          style={{
            color: C.lime,
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: 2,
            fontFamily: 'var(--font-display)',
          }}
        >
          QA-GYM
        </span>
        <span
          aria-hidden="true"
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: C.lime,
            display: 'inline-block',
          }}
        />
      </div>
      <div
        aria-hidden="true"
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          backgroundColor: '#fff',
          display: 'grid',
          placeItems: 'center',
        }}
      >
        <AppIcon name="person-outline" size={20} color="#283500" />
      </div>
    </header>
  );
}

export function AuthField({
  label,
  icon,
  error,
  hint,
  password,
  right,
  id: customId,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  icon: string;
  error?: string;
  hint?: string;
  password?: boolean;
  right?: ReactNode;
}) {
  const autoId = useId();
  const inputId = customId || autoId;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const [visible, setVisible] = useState(false);
  const [touched, setTouched] = useState(false);

  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="qa-field">
      <label htmlFor={inputId} className="qa-label">
        {label}
      </label>
      {hint ? (
        <span id={hintId} className="qa-muted" style={{ fontSize: 12 }}>
          {hint}
        </span>
      ) : null}
      <div
        className="qa-input-wrap"
        style={error ? { borderColor: C.error } : undefined}
      >
        <AppIcon name={icon} size={20} color={C.muted} />
        <input
          {...props}
          id={inputId}
          type={password ? (visible ? 'text' : 'password') : props.type || 'text'}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          data-touched={touched ? 'true' : undefined}
          onBlur={(event) => {
            setTouched(true);
            props.onBlur?.(event);
          }}
          className="qa-input"
        />
        {password ? (
          <button
            type="button"
            aria-label={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={visible}
            onClick={() => setVisible((prev) => !prev)}
            style={{
              background: 'transparent',
              border: 0,
              minWidth: 36,
              minHeight: 36,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: C.muted,
            }}
          >
            <AppIcon name={visible ? 'eye-outline' : 'eye-off-outline'} size={20} />
          </button>
        ) : (
          right
        )}
      </div>
      {error ? (
        <p id={errorId} className="qa-error-text" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function AuthButton({
  title,
  icon = 'arrow-forward',
  onClick,
  disabled,
  type = 'button',
}: {
  title: string;
  icon?: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      className="qa-btn-primary"
      onClick={onClick}
      disabled={disabled}
    >
      <span>{title}</span>
      <AppIcon name={icon} size={20} color="#283500" />
    </button>
  );
}

export function AuthDivider({ title }: { title: string }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        margin: '18px 0',
      }}
    >
      <div style={{ flex: 1, height: 1, backgroundColor: '#2c3133' }} />
      <span className="qa-muted" style={{ fontSize: 12, fontWeight: 700 }}>
        {title}
      </span>
      <div style={{ flex: 1, height: 1, backgroundColor: '#2c3133' }} />
    </div>
  );
}

export function AuthLink({
  text,
  action,
  href,
}: {
  text: string;
  action: string;
  href: '/login' | '/register' | '/forgot-password';
}) {
  return (
    <p
      style={{
        textAlign: 'center',
        margin: '20px 0 0',
        fontSize: 14,
        color: C.muted,
      }}
    >
      {text}{' '}
      <Link to={href} style={{ color: C.lime, fontWeight: 700 }}>
        {action}
      </Link>
    </p>
  );
}
