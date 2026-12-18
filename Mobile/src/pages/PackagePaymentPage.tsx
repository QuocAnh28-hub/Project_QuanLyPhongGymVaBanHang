import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { QrCodeView } from '@/components/QrCodeView';
import { ShopRow } from '@/components/ShopCheckoutUi';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { AuthColors as C } from '@/constants/theme';
import { usePageTitle } from '@/hooks/use-page-title';
import { copyToClipboard } from '@/lib/clipboard';
import { formatVND } from '@/lib/package-logic';
import {
  backendPaymentMethodNames,
  getPackagePaymentDetail,
  type PackagePayment,
} from '@/lib/payment-api';

export default function PackagePaymentPage() {
  usePageTitle('Thanh toán gói tập');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { alert } = useUiFeedback();

  const id = Number(params.get('paymentId'));
  const validId = Number.isInteger(id) && id > 0;

  const [order, setOrder] = useState<PackagePayment | null>(null);
  const [loading, setLoading] = useState(validId);
  const [error, setError] = useState(validId ? '' : 'Mã thanh toán không hợp lệ.');
  const [reload, setReload] = useState(0);
  const [reportedPaid, setReportedPaid] = useState(false);

  useEffect(() => {
    if (!validId) return;
    let active = true;
    setLoading(true);
    setError('');
    getPackagePaymentDetail(id)
      .then((detail) => {
        if (active) setOrder(detail);
      })
      .catch((caught) => {
        if (active) {
          setOrder(null);
          setError(
            caught instanceof Error
              ? caught.message
              : 'Không tải được thanh toán gói tập.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, reload, validId]);

  async function copy(text: string, label: string) {
    const ok = await copyToClipboard(text);
    if (ok) await alert('Đã sao chép', label);
    else await alert('Không thể sao chép', 'Vui lòng thử lại.');
  }

  const paid =
    order?.TrangThaiThanhToan === 'SUCCESS' && order?.TrangThaiDangKy === 'ACTIVE';
  const failed = order?.TrangThaiThanhToan === 'FAILED';
  const cancelled = order?.TrangThaiThanhToan === 'CANCELLED';
  const pending = Boolean(order && !paid && !failed && !cancelled);
  const queued =
    order?.ActivationMode === 'QUEUE_AFTER_CURRENT' &&
    Boolean(order.NgayBatDau && new Date(order.NgayBatDau) > new Date());

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0c0f10' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader
          title="THANH TOÁN GÓI TẬP"
          fallbackTo="/packages"
          rightSlot={
            <button
              type="button"
              className="qa-icon-btn"
              aria-label="Hồ sơ"
              onClick={() => navigate('/profile')}
            >
              <AppIcon name="person-circle-outline" size={20} color={C.lime} />
            </button>
          }
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 8,
            marginBottom: 18,
          }}
        >
          {['CHỌN GÓI', 'THÔNG TIN', 'THANH TOÁN'].map((step, index) => (
            <div
              key={step}
              style={{
                padding: '8px 6px',
                borderRadius: 10,
                backgroundColor: index === 2 ? '#232a18' : C.surfaceLow,
                border: `1px solid ${index === 2 ? C.lime : '#2c3133'}`,
                color: C.lime,
                fontSize: 11,
                fontWeight: 800,
                textAlign: 'center',
              }}
            >
              {index + 1}. {step}
            </div>
          ))}
        </div>

        {loading ? (
          <p className="qa-muted">Đang tải đăng ký từ hệ thống...</p>
        ) : error || !order ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <p className="qa-error-text">
              {error || 'Không tìm thấy đăng ký gói tập.'}
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              {validId ? (
                <button
                  type="button"
                  className="qa-btn-primary"
                  onClick={() => setReload((v) => v + 1)}
                >
                  THỬ LẠI
                </button>
              ) : null}
              <button
                type="button"
                className="qa-btn-secondary"
                onClick={() => navigate('/packages', { replace: true })}
              >
                VỀ DANH SÁCH GÓI
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            <section className="qa-card" style={{ display: 'grid', gap: 8 }}>
              <span
                className="qa-chip"
                data-active={paid ? 'true' : undefined}
                style={{
                  justifySelf: 'start',
                  color: failed || cancelled ? C.error : undefined,
                }}
              >
                {paid
                  ? 'THANH TOÁN THÀNH CÔNG'
                  : failed
                    ? 'THANH TOÁN THẤT BẠI'
                    : cancelled
                      ? 'THANH TOÁN ĐÃ HỦY'
                      : 'CHỜ THANH TOÁN'}
              </span>
              <h2 className="qa-h2">
                {paid
                  ? queued
                    ? `Gói tập đã được xếp lịch và sẽ kích hoạt từ ${order.NgayBatDau}.`
                    : 'Gói tập đã được kích hoạt.'
                  : 'Gói tập chưa được kích hoạt.'}
              </h2>
            </section>

            {order.PhuongThucThanhToan === 'CHUYEN_KHOAN' && pending ? (
              <section className="qa-card" style={{ display: 'grid', gap: 14 }}>
                <div className="qa-kicker" style={{ textAlign: 'center' }}>
                  QUÉT MÃ VIETQR ĐỂ THANH TOÁN
                </div>
                {order.transfer ? (
                  <>
                    <QrCodeView
                      value={order.transfer.qrPayload}
                      size={232}
                      backgroundColor="#ffffff"
                      color="#000000"
                      ariaLabel="Mã VietQR thanh toán gói tập"
                    />
                    <div style={{ display: 'grid', gap: 8 }}>
                      <button
                        type="button"
                        className="qa-btn-secondary"
                        style={{ justifyContent: 'space-between' }}
                        onClick={() =>
                          void copy(order.transfer!.accountNo, 'Đã sao chép số tài khoản')
                        }
                      >
                        <span className="qa-muted">TÀI KHOẢN NHẬN</span>
                        <strong className="qa-tabular">{order.transfer.accountNo}</strong>
                      </button>
                      <button
                        type="button"
                        className="qa-btn-secondary"
                        style={{ justifyContent: 'space-between' }}
                        onClick={() =>
                          void copy(
                            String(Math.round(Number(order.SoTien))),
                            'Đã sao chép số tiền'
                          )
                        }
                      >
                        <span className="qa-muted">SỐ TIỀN</span>
                        <strong className="qa-tabular">
                          {formatVND(Number(order.SoTien))}
                        </strong>
                      </button>
                      <button
                        type="button"
                        className="qa-btn-secondary"
                        style={{ justifyContent: 'space-between' }}
                        onClick={() =>
                          void copy(
                            `QAGYM TT${order.ThanhToanID}`,
                            'Đã sao chép nội dung chuyển khoản'
                          )
                        }
                      >
                        <span className="qa-muted">NỘI DUNG CHUYỂN KHOẢN</span>
                        <strong className="qa-tabular">QAGYM TT{order.ThanhToanID}</strong>
                      </button>
                    </div>
                  </>
                ) : (
                  <p className="qa-banner-error" style={{ margin: 0 }}>
                    Chưa cấu hình tài khoản ngân hàng nhận tiền. Vui lòng liên hệ nhân viên QA-Gym trước khi chuyển khoản.
                  </p>
                )}

                <button
                  type="button"
                  className="qa-btn-primary"
                  disabled={reportedPaid}
                  onClick={() => setReportedPaid(true)}
                >
                  {reportedPaid ? 'ĐÃ BÁO CHUYỂN KHOẢN' : 'TÔI ĐÃ CHUYỂN KHOẢN'}
                </button>
                {reportedPaid ? (
                  <p className="qa-banner-success" style={{ margin: 0 }}>
                    Đã ghi nhận yêu cầu, đang chờ xác nhận.
                  </p>
                ) : null}
              </section>
            ) : null}

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <ShopRow label="Mã thanh toán" value={`#${order.ThanhToanID}`} />
              <ShopRow label="Mã đăng ký" value={`#${order.DangKyID}`} />
              <ShopRow label="Gói tập" value={order.TenGoi} />
              <ShopRow label="Thời hạn" value={`${order.SoThang} tháng`} />
              <ShopRow label="Tháng tặng" value={`${order.ThangTang} tháng`} />
              <ShopRow label="Số tiền" value={formatVND(Number(order.SoTien))} />
              <ShopRow
                label="Phương thức"
                value={
                  backendPaymentMethodNames[order.PhuongThucThanhToan] ||
                  order.PhuongThucThanhToan
                }
              />
              <ShopRow label="Ngày kích hoạt" value={order.NgayBatDau} />
              <ShopRow label="Ngày hết hạn" value={order.NgayKetThuc} />
              <ShopRow label="Thanh toán" value={order.TrangThaiThanhToan} />
              <ShopRow label="Đăng ký" value={order.TrangThaiDangKy} />
            </section>

            <div className="qa-card-low" style={{ display: 'grid', gap: 4 }}>
              <strong style={{ color: C.text, fontSize: 14 }}>
                {failed
                  ? 'Thanh toán thất bại'
                  : cancelled
                    ? 'Thanh toán đã hủy'
                    : order.PhuongThucThanhToan === 'TIEN_MAT' && pending
                      ? 'Thanh toán tại lễ tân QA-Gym'
                      : paid
                        ? 'Đã xác nhận thanh toán'
                        : 'Chưa xác nhận thanh toán'}
              </strong>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              <button
                type="button"
                className="qa-btn-secondary"
                onClick={() => setReload((v) => v + 1)}
              >
                TẢI LẠI TRẠNG THÁI
              </button>
              {paid ? (
                <button
                  type="button"
                  className="qa-btn-primary"
                  onClick={() => navigate('/membership-detail', { replace: true })}
                >
                  XEM GÓI TẬP CỦA TÔI
                </button>
              ) : null}
              <button
                type="button"
                className="qa-btn-secondary"
                onClick={() => navigate('/packages', { replace: true })}
              >
                VỀ DANH SÁCH GÓI
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
