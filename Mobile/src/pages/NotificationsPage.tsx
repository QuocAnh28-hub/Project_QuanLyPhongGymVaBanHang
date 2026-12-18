import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import PendingPackageNotice from '@/components/PendingPackageNotice';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  getNotificationPreferences,
  getNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferences,
  type Notification,
  type NotificationPreferences,
} from '@/lib/notification-api';

const SETTING_ITEMS: [keyof Omit<NotificationPreferences, 'TaiKhoanID'>, string][] = [
  ['PushEnabled', 'Push (chưa hỗ trợ gửi)'],
  ['EmailEnabled', 'Email (chưa hỗ trợ gửi)'],
  ['SmsEnabled', 'SMS (chưa hỗ trợ gửi)'],
  ['PtReminderEnabled', 'Nhắc lịch PT'],
  ['PromotionEnabled', 'Ưu đãi'],
  ['TransactionEnabled', 'Giao dịch'],
  ['SystemEnabled', 'Hệ thống'],
];

export default function NotificationsPage() {
  usePageTitle('Thông báo');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { alert } = useUiFeedback();

  const [rows, setRows] = useState<Notification[] | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState('');
  const [showSettings, setShowSettings] = useState(false);

  const load = useCallback(async () => {
    const accountId = user?.accountId;
    if (!accountId) return;
    setError('');
    try {
      const [list, preferences] = await Promise.all([
        getNotifications(accountId),
        getNotificationPreferences(accountId),
      ]);
      setRows(list);
      setPrefs(preferences);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Không tải được thông báo'
      );
      setRows([]);
    }
  }, [user?.accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  function parsePayload(raw: Notification['ActionPayload']) {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return raw;
  }

  async function read(row: Notification) {
    if (!row.NgayDoc) {
      try {
        await markNotificationRead(row.ThongBaoID);
        setRows(
          (current) =>
            current?.map((item) =>
              item.ThongBaoID === row.ThongBaoID
                ? { ...item, NgayDoc: new Date().toISOString() }
                : item
            ) || null
        );
        window.dispatchEvent(new Event('qa-gym-notifications-updated'));
      } catch (caught) {
        await alert(
          'Lỗi',
          caught instanceof Error ? caught.message : 'Không đánh dấu đã đọc được'
        );
        return;
      }
    }

    const payload = parsePayload(row.ActionPayload);
    if (row.ActionType === 'MEMBERSHIP') navigate('/membership-detail');
    else if (row.ActionType === 'PT' && payload?.ThuePTID) navigate('/pt-schedule');
    else if (row.ActionType === 'ORDER' && payload?.DonHangID) {
      navigate(`/order-payment?orderId=${String(payload.DonHangID)}`);
    }
  }

  async function readAll() {
    if (!user?.accountId) return;
    try {
      await markAllNotificationsRead(user.accountId);
      setRows(
        (current) =>
          current?.map((item) => ({
            ...item,
            NgayDoc: item.NgayDoc || new Date().toISOString(),
          })) || null
      );
      window.dispatchEvent(new Event('qa-gym-notifications-updated'));
    } catch (caught) {
      await alert(
        'Lỗi',
        caught instanceof Error ? caught.message : 'Không đánh dấu đã đọc được'
      );
    }
  }

  async function toggle(
    key: keyof Omit<NotificationPreferences, 'TaiKhoanID'>,
    value: boolean
  ) {
    if (!user?.accountId) return;
    try {
      setPrefs(await updateNotificationPreferences(user.accountId, { [key]: value }));
    } catch (caught) {
      await alert(
        'Lỗi',
        caught instanceof Error ? caught.message : 'Không lưu được cài đặt'
      );
    }
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#101210' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader title="THÔNG BÁO" fallbackTo="/profile" />

        <PendingPackageNotice />

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            marginBottom: 14,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => void readAll()}
            style={{
              background: 'transparent',
              border: 0,
              color: '#d9ff00',
              fontSize: 13,
              fontWeight: 700,
              padding: '6px 0',
            }}
          >
            Đánh dấu tất cả đã đọc
          </button>
          <button
            type="button"
            className="qa-chip"
            aria-expanded={showSettings}
            onClick={() => setShowSettings((prev) => !prev)}
          >
            Cài đặt
          </button>
        </div>

        {showSettings && prefs ? (
          <section
            aria-label="Cài đặt thông báo"
            style={{
              backgroundColor: '#202522',
              borderRadius: 14,
              padding: 16,
              marginBottom: 16,
              display: 'grid',
              gap: 12,
            }}
          >
            {SETTING_ITEMS.map(([key, label]) => (
              <label
                key={key}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  color: '#f0f4ec',
                  fontSize: 14,
                  minHeight: 36,
                  cursor: 'pointer',
                }}
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[key])}
                  onChange={(e) => void toggle(key, e.target.checked)}
                  style={{ width: 20, height: 20, accentColor: '#d9ff00' }}
                />
              </label>
            ))}
          </section>
        ) : null}

        {error ? (
          <button
            type="button"
            className="qa-banner-error"
            onClick={() => void load()}
            style={{ width: '100%', textAlign: 'left', marginBottom: 14 }}
          >
            {error} · Chạm để thử lại
          </button>
        ) : null}

        {rows === null ? (
          <p className="qa-muted">Đang tải...</p>
        ) : rows.length === 0 ? (
          <p className="qa-muted">Chưa có thông báo.</p>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {rows.map((row) => (
              <button
                key={row.ThongBaoID}
                type="button"
                onClick={() => void read(row)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: 16,
                  borderRadius: 12,
                  backgroundColor: '#202522',
                  border: '1px solid #2b322e',
                  borderLeft: !row.NgayDoc ? '3px solid #d9ff00' : '1px solid #2b322e',
                  display: 'grid',
                  gap: 6,
                }}
              >
                <span style={{ color: '#aebaaa', fontSize: 11 }}>
                  {row.DanhMuc} · {new Date(row.NgayTao).toLocaleString('vi-VN')}
                </span>
                <strong style={{ color: '#ffffff', fontSize: 15 }}>
                  {row.TieuDe}
                </strong>
                <span style={{ color: '#d4ded1', fontSize: 13, lineHeight: 1.5 }}>
                  {row.NoiDung}
                </span>
                {!row.NgayDoc ? (
                  <span style={{ color: '#d9ff00', fontSize: 11, fontWeight: 700 }}>
                    Chưa đọc
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
