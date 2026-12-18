import { useSyncExternalStore, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { applyPwaUpdate, getPwaSnapshot, subscribePwaState } from '@/lib/pwa';
import { AppIcon } from './AppIcon';

const TAB_ITEMS = [
  { to: '/', label: 'Tổng quan', icon: 'home', end: true },
  { to: '/packages', label: 'Gói tập', icon: 'packages', end: false },
  { to: '/product', label: 'Sản phẩm', icon: 'shopping-bag', end: false },
  { to: '/pt', label: 'HLV', icon: 'pt', end: false },
  { to: '/profile', label: 'Cá nhân', icon: 'profile', end: false },
] as const;

export function PwaSystemBars() {
  const pwa = useSyncExternalStore(subscribePwaState, getPwaSnapshot, getPwaSnapshot);

  return (
    <>
      {!pwa.online ? (
        <div className="qa-offline-bar" role="status">
          Đang ngoại tuyến — Dữ liệu mới sẽ tự đồng bộ khi có kết nối mạng.
        </div>
      ) : null}
      {pwa.updateAvailable ? (
        <div className="qa-update-bar" role="status">
          <span>Đã có phiên bản QA-Gym PWA mới.</span>
          <button type="button" onClick={applyPwaUpdate}>
            Cập nhật ngay
          </button>
        </div>
      ) : null}
    </>
  );
}

export default function AppTabsLayout({ children }: { children: ReactNode }) {
  return (
    <div style={{ minHeight: '100dvh', width: '100%', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <main className="qa-app-main">{children}</main>

      <nav className="qa-tabbar" aria-label="Điều hướng chính">
        <div className="qa-tabbar-inner">
          {TAB_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className="qa-tab-link"
            >
              {({ isActive }) => (
                <>
                  <AppIcon
                    name={item.icon}
                    size={20}
                    color={isActive ? 'var(--lime)' : 'var(--muted)'}
                  />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
