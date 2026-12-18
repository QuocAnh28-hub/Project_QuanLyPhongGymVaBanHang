import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { ShopRow } from '@/components/ShopCheckoutUi';
import { SubPageHeader } from '@/components/SubPageHeader';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { getCheckInHistory } from '@/lib/check-in-api';
import { isCompleted } from '@/lib/check-in-summary';
import {
  getOwnedMemberships,
  type CurrentMembership,
} from '@/lib/membership-api';
import { getActivePackageDetail, packageFromApiDetail } from '@/lib/package-api';
import { formatVND, startOfDay } from '@/lib/package-logic';
import type { GymPackage } from '@/lib/packages';
import { backendPaymentMethodNames } from '@/lib/payment-api';

export default function MembershipDetailPage() {
  usePageTitle('Gói tập của tôi');
  const navigate = useNavigate();
  const { user } = useAuth();
  const accountId = user?.accountId;

  const [membership, setMembership] = useState<CurrentMembership | null>(null);
  const [upcoming, setUpcoming] = useState<CurrentMembership[]>([]);
  const [pkgDetail, setPkgDetail] = useState<GymPackage | null>(null);
  const [completedSessions, setCompletedSessions] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!accountId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [owned, history] = await Promise.all([
        getOwnedMemberships(accountId),
        getCheckInHistory(accountId).catch(() => []),
      ]);
      setMembership(owned.current);
      setUpcoming(owned.upcoming);
      setCompletedSessions(history.filter(isCompleted).length);
      if (owned.current?.GoiTapID) {
        const detail = await getActivePackageDetail(owned.current.GoiTapID)
          .then(packageFromApiDetail)
          .catch(() => null);
        setPkgDetail(detail);
      } else {
        setPkgDetail(null);
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Không thể tải thông tin thẻ tập.'
      );
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const todayMs = startOfDay(new Date()).getTime();
  const isUpcoming = membership?.TinhTrangSuDung === 'UPCOMING';
  const remainingDays = membership
    ? Math.max(
        0,
        Math.ceil(
          (startOfDay(new Date(membership.NgayKetThuc)).getTime() - todayMs) /
            86400000
        )
      )
    : 0;
  const startsInDays = membership
    ? Math.max(
        0,
        Math.ceil(
          (startOfDay(new Date(membership.NgayBatDau)).getTime() - todayMs) /
            86400000
        )
      )
    : 0;

  const hasGuestPass = Boolean(
    pkgDetail?.privileges.some(
      (p) => p.code === 'GUEST_PASS' || p.id === 'companion'
    )
  );

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: C.background }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader
          title="WORKOUT PACKAGES"
          fallbackTo="/profile"
          backLabel="Quay lại Cá nhân"
        />

        <section style={{ marginBottom: 18 }}>
          <div className="qa-kicker" style={{ marginBottom: 4 }}>
            QA-GYM ELITE ACCESS
          </div>
          <h1 className="qa-h1" style={{ fontSize: 24 }}>
            GÓI TẬP CỦA TÔI
          </h1>
        </section>

        {loading ? (
          <p className="qa-muted">Đang tải gói tập...</p>
        ) : error ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <h2 className="qa-h2">Không tải được thông tin thẻ</h2>
            <p className="qa-error-text">{error}</p>
            <button type="button" className="qa-btn-primary" onClick={() => void load()}>
              THỬ LẠI
            </button>
          </div>
        ) : !membership && upcoming.length === 0 ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <h2 className="qa-h2">Bạn chưa có gói tập đang hoạt động</h2>
            <p className="qa-muted" style={{ margin: 0 }}>
              Gói chờ thanh toán không được hiển thị như thẻ đang dùng.
            </p>
            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => navigate('/packages', { replace: true })}
            >
              KHÁM PHÁ GÓI TẬP
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            {membership ? (
              <section
                className="qa-card"
                style={{
                  borderColor: '#48552d',
                  backgroundColor: '#1b2218',
                  display: 'grid',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span
                    className="qa-chip"
                    data-active="true"
                    style={{ fontSize: 11, minHeight: 28, padding: '4px 10px' }}
                  >
                    {isUpcoming ? 'CHỜ KÍCH HOẠT' : 'ĐANG HOẠT ĐỘNG'}
                  </span>
                  <span className="qa-tabular" style={{ color: C.lime, fontWeight: 800 }}>
                    MÃ THẺ QA-{membership.DangKyID}
                  </span>
                </div>

                <div>
                  <div className="qa-muted" style={{ fontSize: 11 }}>
                    HỘI VIÊN SỞ HỮU: {user?.name}
                  </div>
                  <h2 className="qa-h2" style={{ fontSize: 22, marginTop: 4 }}>
                    {membership.TenGoi}
                  </h2>
                  <div style={{ color: C.mint, fontSize: 13, fontWeight: 700, marginTop: 4 }}>
                    {isUpcoming
                      ? `Bắt đầu sau ${startsInDays} ngày`
                      : `Còn lại ${remainingDays} ngày`}{' '}
                    · Hết hạn: {membership.NgayKetThuc}
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 8 }}>
                  <ShopRow label="Mã đăng ký" value={`#${membership.DangKyID}`} />
                  <ShopRow label="Mã thanh toán" value={`#${membership.ThanhToanID}`} />
                  <ShopRow label="Thời hạn" value={`${membership.SoThang} tháng`} />
                  <ShopRow label="Tháng tặng" value={`${membership.ThangTang} tháng`} />
                  <ShopRow label="Ngày bắt đầu" value={membership.NgayBatDau} />
                  <ShopRow label="Ngày hết hạn" value={membership.NgayKetThuc} />
                  <ShopRow
                    label="Đã thanh toán"
                    value={formatVND(Number(membership.GiaThanhToan))}
                  />
                  <ShopRow
                    label="Phương thức"
                    value={
                      backendPaymentMethodNames[membership.PhuongThucThanhToan] ||
                      membership.PhuongThucThanhToan
                    }
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    className="qa-btn-primary"
                    onClick={() => navigate('/check-in-pass')}
                  >
                    MÃ CHECK-IN QR
                  </button>
                  <button
                    type="button"
                    className="qa-btn-secondary"
                    onClick={() =>
                      navigate(
                        `/package-detail?id=${membership.GoiTapID}&renewal=${membership.DangKyID}`
                      )
                    }
                  >
                    GIA HẠN GÓI
                  </button>
                </div>
              </section>
            ) : null}

            <section className="qa-card" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="qa-kicker">THỐNG KÊ SỬ DỤNG GÓI</span>
                <span className="qa-muted" style={{ fontSize: 11 }}>
                  Dữ liệu hiện tại
                </span>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                  gap: 8,
                }}
              >
                <div style={{ padding: 10, borderRadius: 10, backgroundColor: C.surfaceLow }}>
                  <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                    TỔNG BUỔI
                  </div>
                  <div className="qa-tabular" style={{ color: C.lime, fontSize: 20, fontWeight: 800 }}>
                    {completedSessions}
                  </div>
                  <div className="qa-muted" style={{ fontSize: 10 }}>
                    Đã check-in hoàn tất
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, backgroundColor: C.surfaceLow }}>
                  <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                    CÙNG PT
                  </div>
                  <div className="qa-tabular" style={{ color: C.text, fontSize: 20, fontWeight: 800 }}>
                    0
                  </div>
                  <div className="qa-muted" style={{ fontSize: 10 }}>
                    Chưa có dữ liệu PT
                  </div>
                </div>
                <div style={{ padding: 10, borderRadius: 10, backgroundColor: C.surfaceLow }}>
                  <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                    DẪN BẠN
                  </div>
                  <div className="qa-tabular" style={{ color: C.mint, fontSize: 20, fontWeight: 800 }}>
                    {hasGuestPass ? '1' : '0'}
                  </div>
                  <div className="qa-muted" style={{ fontSize: 10 }}>
                    Quyền guest pass
                  </div>
                </div>
              </div>
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span className="qa-kicker">ĐẶC QUYỀN GÓI</span>
                <span className="qa-muted" style={{ fontSize: 11, fontWeight: 700 }}>
                  {pkgDetail?.privileges.length ?? 0} QUYỀN LỢI
                </span>
              </div>
              {pkgDetail?.privileges.length ? (
                pkgDetail.privileges.map((priv) => (
                  <div key={priv.id} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <AppIcon name={priv.icon} size={18} color={C.lime} />
                    <span style={{ fontSize: 13 }}>{priv.title}</span>
                  </div>
                ))
              ) : (
                <p className="qa-muted" style={{ margin: 0 }}>
                  Chưa có dữ liệu quyền lợi cho gói này.
                </p>
              )}
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <div className="qa-kicker">GÓI ĐÃ MUA - CHỜ KÍCH HOẠT</div>
              {upcoming.length === 0 ? (
                <p className="qa-muted" style={{ margin: 0 }}>
                  Bạn chưa có gói chờ kích hoạt.
                </p>
              ) : (
                upcoming.map((item, idx) => {
                  const days = Math.max(
                    0,
                    Math.ceil(
                      (startOfDay(new Date(item.NgayBatDau)).getTime() - todayMs) /
                        86400000
                    )
                  );
                  return (
                    <div
                      key={item.DangKyID}
                      className="qa-card-low"
                      style={{ display: 'grid', gap: 4 }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <strong style={{ color: C.text }}>
                          Gói tiếp theo #{idx + 1}: {item.TenGoi}
                        </strong>
                        <span style={{ color: C.lime, fontSize: 11, fontWeight: 800 }}>
                          CHỜ KÍCH HOẠT
                        </span>
                      </div>
                      <span className="qa-muted" style={{ fontSize: 12 }}>
                        Còn {days} ngày đến khi kích hoạt ({item.NgayBatDau} →{' '}
                        {item.NgayKetThuc})
                      </span>
                    </div>
                  );
                })
              )}
            </section>

            <section className="qa-card-low" style={{ display: 'grid', gap: 10, opacity: 0.72 }}>
              <div className="qa-kicker">HỢP ĐỒNG &amp; BẢO LƯU</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: 13 }}>Hợp đồng điện tử</strong>
                  <div className="qa-muted" style={{ fontSize: 12 }}>
                    Chưa có tệp hợp đồng PDF
                  </div>
                </div>
                <span className="qa-chip">TẢI PDF</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: 13 }}>Đóng băng / Bảo lưu thẻ</strong>
                  <div className="qa-muted" style={{ fontSize: 12 }}>
                    Chưa kết nối quy trình yêu cầu bảo lưu
                  </div>
                </div>
                <span className="qa-chip">YÊU CẦU</span>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
