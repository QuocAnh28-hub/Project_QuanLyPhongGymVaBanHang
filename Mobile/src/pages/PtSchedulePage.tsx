import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { ShopRow } from '@/components/ShopCheckoutUi';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { cancelPTBooking, getMyPTBookings, type ApiPTBooking } from '@/lib/pt-api';

const statusLabels: Record<ApiPTBooking['TrangThai'], string> = {
  PENDING: 'CHỜ XÁC NHẬN',
  CONFIRMED: 'ĐÃ XÁC NHẬN',
  COMPLETED: 'HOÀN THÀNH',
  CANCELLED: 'ĐÃ HỦY',
};

export default function PtSchedulePage() {
  usePageTitle('Lịch thuê PT');
  const navigate = useNavigate();
  const { user } = useAuth();
  const { confirm, alert } = useUiFeedback();
  const accountId = user?.accountId;

  const [bookings, setBookings] = useState<ApiPTBooking[]>([]);
  const [loading, setLoading] = useState(true);
  const [cancelingId, setCancelingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(async () => {
    setNowMs(Date.now());
    if (!accountId) {
      setError('Không tìm thấy tài khoản đăng nhập.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setBookings(await getMyPTBookings(accountId));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Không tải được lịch thuê PT.'
      );
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function cancelBooking(item: ApiPTBooking) {
    if (!accountId || cancelingId !== null) return;
    const ok = await confirm({
      title: 'Hủy lịch PT',
      message: `Bạn muốn hủy lịch với ${item.HoTenPT}?`,
      confirmLabel: 'Hủy lịch',
      cancelLabel: 'Không',
      danger: true,
    });
    if (!ok) return;

    setCancelingId(item.ThuePTID);
    try {
      await cancelPTBooking({ accountId, bookingId: item.ThuePTID });
      await load();
    } catch (caught) {
      await alert(
        'Không thể hủy',
        caught instanceof Error ? caught.message : 'Vui lòng thử lại.'
      );
    } finally {
      setCancelingId(null);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0d1011' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader
          title="LỊCH THUÊ PT"
          fallbackTo="/profile"
          rightSlot={
            <button
              type="button"
              className="qa-icon-btn"
              aria-label="Đặt lịch PT mới"
              onClick={() => navigate('/pt')}
            >
              <AppIcon name="add" size={20} color="#d9ff00" />
            </button>
          }
        />

        <section style={{ marginBottom: 18 }}>
          <div className="qa-kicker" style={{ marginBottom: 4 }}>
            DỮ LIỆU TỪ HỆ THỐNG
          </div>
          <h1 className="qa-h1" style={{ fontSize: 24 }}>
            LỊCH PT CỦA TÔI
          </h1>
        </section>

        {error ? (
          <button
            type="button"
            className="qa-banner-error"
            onClick={() => void load()}
            style={{ width: '100%', textAlign: 'left', marginBottom: 14 }}
          >
            {error} (Chạm để thử lại)
          </button>
        ) : null}

        {loading ? (
          <p className="qa-muted">Đang tải lịch thuê PT...</p>
        ) : bookings.length === 0 ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <p className="qa-muted" style={{ margin: 0 }}>
              Bạn chưa có lịch thuê PT
            </p>
            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => navigate('/pt')}
            >
              CHỌN HUẤN LUYỆN VIÊN
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {bookings.map((item) => {
              const slotMs = new Date(`${item.NgayLam}T${item.GioBatDau}`).getTime();
              const canCancel =
                ['PENDING', 'CONFIRMED'].includes(item.TrangThai) &&
                (!Number.isFinite(slotMs) || slotMs > nowMs);

              return (
                <article key={item.ThuePTID} className="qa-card" style={{ display: 'grid', gap: 10 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ color: C.text, fontSize: 16 }}>
                      {item.HoTenPT}
                    </strong>
                    <span
                      className="qa-chip"
                      data-active={item.TrangThai === 'CONFIRMED' ? 'true' : undefined}
                      style={{
                        color: item.TrangThai === 'CANCELLED' ? C.error : undefined,
                      }}
                    >
                      {statusLabels[item.TrangThai] || item.TrangThai}
                    </span>
                  </div>

                  <ShopRow label="Ngày tập" value={item.NgayLam} />
                  <ShopRow
                    label="Khung giờ"
                    value={`${item.GioBatDau.slice(0, 5)} - ${item.GioKetThuc.slice(0, 5)}`}
                  />
                  <ShopRow
                    label="Giá thuê"
                    value={`${Number(item.GiaThue).toLocaleString('vi-VN')}đ`}
                  />
                  {item.GhiChu ? <ShopRow label="Ghi chú" value={item.GhiChu} /> : null}

                  {canCancel ? (
                    <button
                      type="button"
                      className="qa-btn-secondary"
                      style={{ color: C.error }}
                      disabled={cancelingId !== null}
                      onClick={() => void cancelBooking(item)}
                    >
                      {cancelingId === item.ThuePTID ? 'ĐANG HỦY...' : 'HỦY LỊCH'}
                    </button>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
