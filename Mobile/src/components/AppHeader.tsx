import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { getNotifications } from '@/lib/notification-api';
import { AppIcon } from './AppIcon';

export default function AppHeader() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [unread, setUnread] = useState(0);

  const loadUnread = useCallback(() => {
    const accountId = user?.accountId;
    if (!accountId) {
      setUnread(0);
      return () => {};
    }
    let live = true;
    getNotifications(accountId)
      .then((rows) => {
        if (live) setUnread(rows.filter((row) => !row.NgayDoc).length);
      })
      .catch(() => {
        if (live) setUnread(0);
      });
    return () => {
      live = false;
    };
  }, [user?.accountId]);

  useEffect(() => {
    const cleanup = loadUnread();
    const onFocusOrUpdate = () => {
      if (document.visibilityState !== 'hidden') {
        loadUnread();
      }
    };
    window.addEventListener('focus', onFocusOrUpdate);
    document.addEventListener('visibilitychange', onFocusOrUpdate);
    window.addEventListener('qa-gym-notifications-updated', onFocusOrUpdate);
    return () => {
      cleanup();
      window.removeEventListener('focus', onFocusOrUpdate);
      document.removeEventListener('visibilitychange', onFocusOrUpdate);
      window.removeEventListener('qa-gym-notifications-updated', onFocusOrUpdate);
    };
  }, [loadUnread, location.pathname]);

  return (
    <header className="qa-topbar">
      <div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontFamily: 'var(--font-display)',
            fontSize: 22,
            fontWeight: 900,
            letterSpacing: '0.06em',
            color: '#f3f5ec',
          }}
        >
          <AppIcon name="barbell" size={22} color="#ffffff" />
          <span>
            QA-GYM<span style={{ color: '#d9ff00' }}>.</span>
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            color: '#899083',
            fontSize: 12,
            marginTop: 4,
          }}
        >
          <AppIcon name="map-marker" size={12} color="#899083" />
          <span>Khoái Châu, Hưng Yên</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          className="qa-icon-btn"
          onClick={() => navigate('/notifications')}
          aria-label={`Thông báo, ${user ? unread : 0} chưa đọc`}
        >
          <AppIcon name="bell" size={20} color="#cfcfcf" />
          {user && unread > 0 ? (
            <span className="qa-badge-count">{unread > 9 ? '9+' : unread}</span>
          ) : null}
        </button>
        <button
          type="button"
          className="qa-icon-btn"
          onClick={() => navigate('/cart')}
          aria-label="Mở giỏ hàng"
        >
          <AppIcon name="shopping-cart" size={20} color="#f5f9ed" />
        </button>
      </div>
    </header>
  );
}
