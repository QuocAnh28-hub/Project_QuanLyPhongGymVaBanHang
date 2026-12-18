import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  getOwnedMemberships,
  getRegistrationDetail,
  type ActivationMode,
  type RegistrationDetail,
} from '@/lib/membership-api';
import {
  createPackagePayment,
  getPaymentByRegistration,
  type PaymentMethod,
} from '@/lib/payment-api';

export default function PackageResumePage() {
  usePageTitle('Tiếp tục đăng ký');
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { confirm } = useUiFeedback();

  const id = Number(params.get('registrationId'));
  const lock = useRef(false);

  const [row, setRow] = useState<RegistrationDetail | null>(null);
  const [hasMembership, setHasMembership] = useState(false);
  const [mode, setMode] = useState<ActivationMode>('QUEUE_AFTER_CURRENT');
  const [method, setMethod] = useState<PaymentMethod>('vietqr');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const accountId = user?.accountId;
    if (!accountId) {
      setError('Vui lòng đăng nhập để tiếp tục đăng ký.');
      setLoading(false);
      return;
    }
    if (!Number.isSafeInteger(id) || id <= 0) {
      setError('Mã đăng ký không hợp lệ.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [registration, payment, owned] = await Promise.all([
        getRegistrationDetail(id),
        getPaymentByRegistration(id),
        getOwnedMemberships(accountId),
      ]);
      if (payment && (payment.TrangThaiThanhToan === 'PENDING' || payment.TrangThaiThanhToan === 'SUCCESS')) {
        navigateRef.current(`/package-payment?paymentId=${payment.ThanhToanID}`, {
          replace: true,
        });
        return;
      }
      if (
        registration.TrangThai !== 'PENDING' ||
        payment?.TrangThaiThanhToan === 'CANCELLED'
      ) {
        setError('Đăng ký này không còn chờ thanh toán.');
        setRow(null);
        return;
      }
      setHasMembership(Boolean(owned.current || owned.upcoming.length > 0));
      setRow(registration);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Không tải được đăng ký.'
      );
      setRow(null);
    } finally {
      setLoading(false);
    }
  }, [id, user?.accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pickMode(nextMode: ActivationMode) {
    if (nextMode === 'REPLACE_NOW') {
      const ok = await confirm({
        title: 'Kích hoạt gói mới ngay?',
        message:
          'Thời gian còn lại của gói hiện tại sẽ không được cộng sang gói mới. Chưa hỗ trợ hoàn tiền tự động.',
        confirmLabel: 'Xác nhận',
        cancelLabel: 'Hủy',
        danger: true,
      });
      if (!ok) return;
    }
    setMode(nextMode);
  }

  async function continuePayment() {
    if (!row || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const existing = await getPaymentByRegistration(row.DangKyID);
      if (existing?.TrangThaiThanhToan === 'CANCELLED') {
        throw new Error('Thanh toán đã bị hủy.');
      }
      const payment =
        existing &&
        (existing.TrangThaiThanhToan === 'PENDING' ||
          existing.TrangThaiThanhToan === 'SUCCESS')
          ? existing
          : await createPackagePayment({
              registrationId: row.DangKyID,
              paymentMethod: method,
              activationMode: hasMembership ? mode : 'REPLACE_NOW',
            });
      navigate(`/package-payment?paymentId=${payment.ThanhToanID}`, {
        replace: true,
      });
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Không thể tiếp tục thanh toán.'
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0c0f10' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader title="Tiếp tục đăng ký" fallbackTo="/" />

        <p className="qa-muted" style={{ margin: '0 0 18px' }}>
          Thông tin gói đã được lưu. Bạn có thể hoàn tất thanh toán cho đăng ký này.
        </p>

        {error ? (
          <div className="qa-banner-error" style={{ marginBottom: 14, display: 'grid', gap: 10 }}>
            <span>{error}</span>
            {!row ? (
              <button
                type="button"
                className="qa-btn-secondary"
                style={{ width: 'auto', minHeight: 38, justifySelf: 'start' }}
                onClick={() => void load()}
              >
                Thử lại
              </button>
            ) : null}
          </div>
        ) : null}

        {loading ? (
          <p className="qa-muted">Đang tải đăng ký…</p>
        ) : row ? (
          <div style={{ display: 'grid', gap: 16 }}>
            <section className="qa-card" style={{ display: 'grid', gap: 6 }}>
              <h2 className="qa-h2">{row.TenGoi}</h2>
              <span className="qa-muted">
                Đăng ký #{row.DangKyID} · {row.SoThang} tháng
              </span>
              <span className="qa-muted">
                Ngày dự kiến bắt đầu: {row.NgayBatDau}
              </span>
              <strong
                className="qa-tabular"
                style={{ fontSize: 22, color: C.lime, marginTop: 4 }}
              >
                {Number(row.GiaThanhToan).toLocaleString('vi-VN')}đ
              </strong>
            </section>

            {hasMembership ? (
              <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
                <h2 className="qa-h2" style={{ fontSize: 16 }}>
                  Thời điểm kích hoạt
                </h2>
                <button
                  type="button"
                  className="qa-btn-choice"
                  data-selected={mode === 'QUEUE_AFTER_CURRENT' ? 'true' : undefined}
                  onClick={() => void pickMode('QUEUE_AFTER_CURRENT')}
                >
                  {mode === 'QUEUE_AFTER_CURRENT' ? '●' : '○'}  Sau các gói hiện tại
                </button>
                <button
                  type="button"
                  className="qa-btn-choice"
                  data-selected={mode === 'REPLACE_NOW' ? 'true' : undefined}
                  onClick={() => void pickMode('REPLACE_NOW')}
                >
                  {mode === 'REPLACE_NOW' ? '●' : '○'}  Kích hoạt ngay, thay gói hiện tại
                </button>
              </section>
            ) : null}

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <h2 className="qa-h2" style={{ fontSize: 16 }}>
                Phương thức thanh toán
              </h2>
              <button
                type="button"
                className="qa-btn-choice"
                data-selected={method === 'vietqr' ? 'true' : undefined}
                onClick={() => setMethod('vietqr')}
              >
                {method === 'vietqr' ? '●' : '○'}  VietQR / Chuyển khoản
              </button>
              <button
                type="button"
                className="qa-btn-choice"
                data-selected={method === 'pos' ? 'true' : undefined}
                onClick={() => setMethod('pos')}
              >
                {method === 'pos' ? '●' : '○'}  Thanh toán tại quầy
              </button>
            </section>

            <button
              type="button"
              className="qa-btn-primary"
              disabled={busy || !mode}
              onClick={() => void continuePayment()}
            >
              {busy ? 'Đang xử lý…' : 'Tiếp tục thanh toán'}
            </button>
          </div>
        ) : null}
      </main>
    </div>
  );
}
