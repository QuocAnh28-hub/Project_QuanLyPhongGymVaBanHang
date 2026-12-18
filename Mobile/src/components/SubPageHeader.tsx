import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from './AppIcon';

export function SubPageHeader({
  title,
  fallbackTo = '/',
  backLabel = 'Quay lại',
  rightSlot,
}: {
  title: string;
  fallbackTo?: string;
  backLabel?: string;
  rightSlot?: ReactNode;
}) {
  const navigate = useNavigate();

  return (
    <header className="qa-sub-header">
      <button
        type="button"
        className="qa-icon-btn"
        aria-label={backLabel}
        onClick={() => {
          if (window.history.length > 1) navigate(-1);
          else navigate(fallbackTo, { replace: true });
        }}
      >
        <AppIcon name="arrow-left" size={18} color="#d9ff00" />
      </button>
      <h1
        style={{
          margin: 0,
          fontSize: 16,
          fontWeight: 800,
          color: '#f0f4ec',
          fontFamily: 'var(--font-display)',
          letterSpacing: '0.04em',
          textAlign: 'center',
          flex: 1,
        }}
      >
        {title}
      </h1>
      <div style={{ minWidth: 44, display: 'flex', justifyContent: 'flex-end' }}>
        {rightSlot || null}
      </div>
    </header>
  );
}
