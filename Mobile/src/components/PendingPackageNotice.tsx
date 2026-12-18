import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { getPendingRegistration, type PendingRegistration } from '@/lib/membership-api';
import { AppIcon } from './AppIcon';

export default function PendingPackageNotice() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const accountId = user?.accountId;
  const [state, setState] = useState<{
    accountId: number;
    registration: PendingRegistration | null;
  } | null>(null);

  useEffect(() => {
    let active = true;
    if (!accountId) return () => {};
    getPendingRegistration(accountId)
      .then((registration) => {
        if (active) setState({ accountId, registration });
      })
      .catch(() => {
        if (active) setState(null);
      });
    return () => {
      active = false;
    };
  }, [accountId, location.pathname]);

  const pending = state?.accountId === accountId ? state?.registration : null;
  if (!pending) return null;

  return (
    <button
      type="button"
      onClick={() => navigate(`/package-resume?registrationId=${pending.DangKyID}`)}
      aria-label={`Tiếp tục đăng ký gói ${pending.TenGoi}`}
      style={{
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: 16,
        margin: '14px 0',
        borderRadius: 12,
        border: '1px solid #52652d',
        backgroundColor: '#20271b',
        textAlign: 'left',
      }}
    >
      <span
        style={{
          width: 38,
          height: 38,
          display: 'grid',
          placeItems: 'center',
          flexShrink: 0,
        }}
      >
        <AppIcon name="time-outline" size={24} color="#c3f400" />
      </span>
      <span style={{ flex: 1, display: 'grid', gap: 4 }}>
        <strong style={{ color: '#e2e2e6', fontSize: 14, lineHeight: 1.4 }}>
          Bạn đang đăng ký {pending.TenGoi}
        </strong>
        <span style={{ color: '#adb89d', fontSize: 12 }}>
          {pending.SoThang} tháng · Đăng ký đã được lưu
        </span>
        <span style={{ color: '#c3f400', fontSize: 12, fontWeight: 700, marginTop: 2 }}>
          Tiếp tục đăng ký →
        </span>
      </span>
    </button>
  );
}
