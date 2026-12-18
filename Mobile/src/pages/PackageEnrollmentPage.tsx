import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { ModalDialog } from '@/components/ModalDialog';
import { ShopRow } from '@/components/ShopCheckoutUi';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  getOwnedMemberships,
  registerPackage,
  RegistrationApiError,
  type ActivationMode,
} from '@/lib/membership-api';
import {
  getActivePackageDetail,
  getPackageVoucher,
  packageFromApiDetail,
} from '@/lib/package-api';
import {
  calculatePrice,
  formatVND,
  localDate,
  startOfDay,
  validateMemberForm,
  type Voucher,
} from '@/lib/package-logic';
import type { GymPackage } from '@/lib/packages';
import {
  createPackagePayment,
  getPaymentByRegistration,
  type PaymentMethod,
} from '@/lib/payment-api';

function addDays(base: Date, days: number) {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

export default function PackageEnrollmentPage() {
  usePageTitle('Đăng ký gói tập');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { confirm } = useUiFeedback();

  const packageId = Number(params.get('packageId'));
  const durationId = Number(params.get('durationId'));
  const renewalId = params.get('renewal') || '';
  const validPackageId = Number.isInteger(packageId) && packageId > 0;

  const [selectedItem, setSelectedItem] = useState<GymPackage | null>(null);
  const [loadingPackage, setLoadingPackage] = useState(validPackageId);
  const [loadError, setLoadError] = useState(
    validPackageId ? '' : 'GoiTapID không hợp lệ.'
  );
  const [hasMembership, setHasMembership] = useState(false);

  const [today] = useState(() => startOfDay(new Date()));
  const [activationDate, setActivationDate] = useState(() => localDate(new Date()));
  const [dateModalMode, setDateModalMode] = useState<'closed' | 'preset' | 'custom'>(
    'closed'
  );

  const [voucherCode, setVoucherCode] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState<Voucher | null>(null);
  const [voucherError, setVoucherError] = useState('');
  const [checkingVoucher, setCheckingVoucher] = useState(false);
  const voucherBusyRef = useRef(false);
  const voucherVersionRef = useRef(0);

  const [activationMode, setActivationMode] = useState<ActivationMode>(
    'QUEUE_AFTER_CURRENT'
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('vietqr');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!validPackageId) return;
    let active = true;
    voucherVersionRef.current += 1;
    setLoadingPackage(true);
    setLoadError('');

    getActivePackageDetail(packageId)
      .then((detail) => {
        if (active) setSelectedItem(packageFromApiDetail(detail));
      })
      .catch((caught) => {
        if (active) {
          setSelectedItem(null);
          setLoadError(
            caught instanceof Error
              ? caught.message
              : 'Gói tập hoặc thời hạn không hợp lệ.'
          );
        }
      })
      .finally(() => {
        if (active) setLoadingPackage(false);
      });

    return () => {
      active = false;
    };
  }, [packageId, validPackageId]);

  useEffect(() => {
    const accountId = user?.accountId;
    if (!accountId) return;
    let active = true;
    getOwnedMemberships(accountId)
      .then((owned) => {
        if (active) {
          setHasMembership(Boolean(owned.current || owned.upcoming.length > 0));
        }
      })
      .catch(() => {
        if (active) setHasMembership(false);
      });
    return () => {
      active = false;
    };
  }, [user?.accountId]);

  const selectedOption =
    selectedItem?.durations.find((row) => row.durationId === durationId) ??
    selectedItem?.durations[0];

  const pricing = selectedOption
    ? calculatePrice(selectedOption, appliedVoucher)
    : null;

  async function applyVoucher() {
    if (voucherBusyRef.current) return;
    const trimmed = voucherCode.trim().toUpperCase();
    if (!trimmed) {
      setVoucherError('Vui lòng nhập mã voucher.');
      return;
    }
    if (!selectedOption?.durationId || !selectedItem) {
      setVoucherError('Vui lòng chọn thời hạn gói tập.');
      return;
    }
    if (appliedVoucher?.code === trimmed) {
      setVoucherError('Mã này đã được áp dụng.');
      return;
    }

    const version = voucherVersionRef.current;
    voucherBusyRef.current = true;
    setCheckingVoucher(true);
    setVoucherError('');
    try {
      const voucher = await getPackageVoucher(
        selectedItem.apiId,
        selectedOption.durationId,
        trimmed
      );
      if (voucherVersionRef.current === version) {
        setAppliedVoucher(voucher);
        setVoucherCode(voucher.code);
      }
    } catch (caught) {
      if (voucherVersionRef.current === version) {
        setAppliedVoucher(null);
        setVoucherError(
          caught instanceof Error ? caught.message : 'Không kiểm tra được mã voucher.'
        );
      }
    } finally {
      voucherBusyRef.current = false;
      setCheckingVoucher(false);
    }
  }

  async function selectActivationMode(mode: ActivationMode) {
    if (mode === 'REPLACE_NOW') {
      const confirmed = await confirm({
        title: 'Xác nhận kích hoạt ngay',
        message:
          'Phần thời gian còn lại của gói hiện tại sẽ không được cộng sang gói mới và hiện chưa hỗ trợ hoàn tiền tự động.',
        confirmLabel: 'Tôi hiểu và xác nhận',
        cancelLabel: 'Hủy',
        danger: true,
      });
      if (!confirmed) return;
    }
    setActivationMode(mode);
  }

  async function submit() {
    if (submitting || !selectedItem || !selectedOption) return;

    const formValues = {
      name: user?.name || '',
      phone: user?.phone || '',
      email: user?.email || '',
      activationDate,
    };
    const nextErrors: Record<string, string> = {
      ...validateMemberForm(formValues, today),
    };
    if (!termsAccepted) {
      nextErrors.terms = 'Bạn cần đồng ý điều khoản để tiếp tục.';
    }

    if (Object.keys(nextErrors).length > 0) {
      nextErrors.submit = 'Vui lòng kiểm tra các thông tin bắt buộc ở phía trên.';
      setErrors(nextErrors);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    if (selectedItem.availability !== 'active') {
      setErrors({ submit: 'Gói hiện không mở đăng ký.' });
      return;
    }
    if (!user?.accountId) {
      setErrors({ submit: 'Phiên đăng nhập chưa có TaiKhoanID từ backend.' });
      return;
    }
    if (!selectedOption.durationId) {
      setErrors({ submit: 'Thời hạn đã chọn không tồn tại trên backend.' });
      return;
    }

    setSubmitting(true);
    setErrors({});
    try {
      const owned = await getOwnedMemberships(user.accountId).catch(() => null);
      const ownsPackage = Boolean(
        owned && (owned.current || owned.upcoming.length > 0)
      );
      if (ownsPackage && !activationMode) {
        setErrors({ submit: 'Vui lòng chọn thời điểm kích hoạt gói mới.' });
        return;
      }

      if (renewalId) {
        const expectedRenewal = Number(renewalId);
        const matchesRenewal =
          owned?.current &&
          owned.current.DangKyID === expectedRenewal &&
          owned.current.GoiTapID === selectedItem.apiId;
        if (!matchesRenewal) {
          setErrors({ submit: 'Gói gia hạn không hợp lệ.' });
          return;
        }
      }

      const mode = ownsPackage ? activationMode : 'REPLACE_NOW';
      const registration = await registerPackage({
        accountId: user.accountId,
        packageId: selectedItem.apiId,
        durationId: selectedOption.durationId,
        activationDate,
        activationMode: mode,
        voucherCode: appliedVoucher?.code ?? null,
      });

      const existingPayment = await getPaymentByRegistration(
        registration.DangKyID
      ).catch(() => null);
      const payment =
        existingPayment && existingPayment.TrangThaiThanhToan !== 'SUCCESS'
          ? existingPayment
          : await createPackagePayment({
              registrationId: registration.DangKyID,
              paymentMethod,
              activationMode: mode,
            });

      navigate(`/package-payment?paymentId=${payment.ThanhToanID}`, {
        replace: true,
      });
    } catch (caught) {
      if (
        caught instanceof RegistrationApiError &&
        caught.code === 'PENDING_EXISTS' &&
        caught.registrationId
      ) {
        navigate(`/package-resume?registrationId=${caught.registrationId}`, {
          replace: true,
        });
        return;
      }
      setErrors({
        submit:
          caught instanceof Error
            ? caught.message
            : 'Không thể lưu đơn đăng ký. Vui lòng thử lại.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  const presetDates = [
    { label: 'Bắt đầu ngay hôm nay', value: localDate(today) },
    { label: 'Bắt đầu từ ngày mai', value: localDate(addDays(today, 1)) },
    { label: 'Sau 07 ngày', value: localDate(addDays(today, 7)) },
  ];
  const customDates = Array.from({ length: 31 }, (_, i) => {
    const d = addDays(today, i);
    return {
      value: localDate(d),
      label: d.toLocaleDateString('vi-VN', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    };
  });

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0c0f10' }}>
      <main className="qa-subpage-main" style={{ paddingBottom: 120 }}>
        <SubPageHeader
          title="ĐĂNG KÝ GÓI TẬP"
          fallbackTo={validPackageId ? `/package-detail?id=${packageId}` : '/packages'}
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
                backgroundColor: index === 1 ? '#232a18' : C.surfaceLow,
                border: `1px solid ${index === 1 ? C.lime : '#2c3133'}`,
                color: index <= 1 ? C.lime : C.muted,
                fontSize: 11,
                fontWeight: 800,
                textAlign: 'center',
              }}
            >
              {index + 1}. {step}
            </div>
          ))}
        </div>

        {loadingPackage ? (
          <p className="qa-muted">Đang tải thông tin gói tập...</p>
        ) : loadError || !selectedItem || !selectedOption || !pricing ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <p className="qa-error-text">
              {loadError || 'Gói tập hoặc thời hạn không hợp lệ.'}
            </p>
            <button
              type="button"
              className="qa-btn-secondary"
              onClick={() => navigate(`/package-detail?id=${packageId}`, { replace: true })}
            >
              QUAY LẠI CHI TIẾT GÓI
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ color: C.text, fontSize: 16 }}>{selectedItem.name}</strong>
                {selectedOption.packagePromotion > 0 ? (
                  <span style={{ color: C.lime, fontSize: 11, fontWeight: 800 }}>
                    TIẾT KIỆM {formatVND(selectedOption.packagePromotion)}
                  </span>
                ) : null}
              </div>
              <span className="qa-muted" style={{ fontSize: 13 }}>
                {selectedOption.months} tháng
                {selectedOption.bonusMonths
                  ? ` + ${selectedOption.bonusMonths} tháng tặng`
                  : ''}
              </span>
              {selectedItem.privileges.length > 0 ? (
                <div style={{ display: 'grid', gap: 6, marginTop: 4 }}>
                  <span className="qa-label">ĐẶC QUYỀN ĐI KÈM CỦA GÓI</span>
                  {selectedItem.privileges.slice(0, 4).map((p) => (
                    <span key={p.id} style={{ fontSize: 12, color: C.muted }}>
                      ✓ {p.title}
                    </span>
                  ))}
                </div>
              ) : null}
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 className="qa-h2" style={{ fontSize: 16 }}>
                  Thông tin hội viên
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  style={{
                    background: 'transparent',
                    border: 0,
                    color: C.lime,
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  SỬA TRONG HỒ SƠ →
                </button>
              </div>
              <ShopRow label="HỌ VÀ TÊN" value={user?.name || 'Chưa cập nhật'} />
              <ShopRow label="SỐ ĐIỆN THOẠI LIÊN HỆ" value={user?.phone || 'Chưa cập nhật'} />
              <ShopRow label="EMAIL NHẬN HỢP ĐỒNG E-CONTRACT" value={user?.email || 'Chưa cập nhật'} />
              {errors.name || errors.phone || errors.email ? (
                <p className="qa-error-text">
                  {errors.name || errors.phone || errors.email}
                </p>
              ) : null}

              <div>
                <span className="qa-label" style={{ display: 'block', marginBottom: 6 }}>
                  NGÀY KÍCH HOẠT THẺ
                </span>
                <button
                  type="button"
                  className="qa-btn-secondary"
                  style={{ justifyContent: 'space-between' }}
                  onClick={() => setDateModalMode('preset')}
                >
                  <span>{activationDate}</span>
                  <AppIcon name="calendar" size={16} color={C.lime} />
                </button>
                {errors.activationDate ? (
                  <p className="qa-error-text" style={{ marginTop: 6 }}>
                    {errors.activationDate}
                  </p>
                ) : null}
              </div>
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 className="qa-h2" style={{ fontSize: 16 }}>
                  Mã giảm giá / Voucher
                </h2>
                {appliedVoucher ? (
                  <span style={{ color: C.mint, fontSize: 11, fontWeight: 800 }}>
                    ĐÃ ÁP DỤNG 1 MÃ
                  </span>
                ) : null}
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={voucherCode}
                  onChange={(e) => {
                    setVoucherCode(e.target.value.toUpperCase());
                    setAppliedVoucher(null);
                    setVoucherError('');
                  }}
                  placeholder="NHẬP MÃ"
                  className="qa-input-standalone"
                  style={{ flex: 1, textTransform: 'uppercase' }}
                />
                <button
                  type="button"
                  className="qa-btn-primary"
                  style={{ width: 'auto', minWidth: 112 }}
                  disabled={checkingVoucher}
                  onClick={() => void applyVoucher()}
                >
                  {checkingVoucher ? 'ĐANG KIỂM TRA…' : 'ÁP DỤNG'}
                </button>
              </div>

              {voucherError ? <p className="qa-error-text">{voucherError}</p> : null}

              {appliedVoucher ? (
                <div
                  className="qa-banner-success"
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                >
                  <span>
                    Mã {appliedVoucher.code} đã giảm -{formatVND(pricing.voucherDiscount)}
                  </span>
                  <button
                    type="button"
                    aria-label="Gỡ mã voucher"
                    onClick={() => {
                      setAppliedVoucher(null);
                      setVoucherCode('');
                    }}
                    style={{ background: 'transparent', border: 0, color: C.mint }}
                  >
                    <AppIcon name="close" size={16} />
                  </button>
                </div>
              ) : null}
            </section>

            {hasMembership ? (
              <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
                <h2 className="qa-h2" style={{ fontSize: 16 }}>
                  Bạn muốn kích hoạt gói mới khi nào?
                </h2>
                <button
                  type="button"
                  className="qa-btn-choice"
                  data-selected={activationMode === 'QUEUE_AFTER_CURRENT' ? 'true' : undefined}
                  onClick={() => void selectActivationMode('QUEUE_AFTER_CURRENT')}
                >
                  {activationMode === 'QUEUE_AFTER_CURRENT' ? '●' : '○'}  CHỜ HẾT GÓI HIỆN TẠI
                </button>
                <button
                  type="button"
                  className="qa-btn-choice"
                  data-selected={activationMode === 'REPLACE_NOW' ? 'true' : undefined}
                  onClick={() => void selectActivationMode('REPLACE_NOW')}
                >
                  {activationMode === 'REPLACE_NOW' ? '●' : '○'}  KÍCH HOẠT NGAY
                </button>
              </section>
            ) : null}

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 className="qa-h2" style={{ fontSize: 16 }}>
                  Phương thức thanh toán
                </h2>
                <span style={{ color: C.mint, fontSize: 11, fontWeight: 800 }}>
                  ♢ BẢO MẬT
                </span>
              </div>
              {[
                {
                  key: 'vietqr' as const,
                  title: 'VietQR / Chuyển khoản 24/7',
                  subtitle: 'Quét mã VietQR động để đối soát chuyển khoản',
                },
                {
                  key: 'pos' as const,
                  title: 'Thanh toán trực tiếp tại quầy',
                  subtitle: 'Nộp phí khi đến phòng tập lần đầu',
                },
              ].map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className="qa-btn-choice"
                  data-selected={paymentMethod === m.key ? 'true' : undefined}
                  onClick={() => setPaymentMethod(m.key)}
                  style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                >
                  <strong>
                    {paymentMethod === m.key ? '●' : '○'}  {m.title}
                  </strong>
                  <span style={{ fontSize: 12, color: C.muted }}>{m.subtitle}</span>
                </button>
              ))}
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <h2 className="qa-h2" style={{ fontSize: 16 }}>
                Bảng kê chi phí thanh toán
              </h2>
              <ShopRow
                label={`Giá gói ${selectedOption.months} tháng`}
                value={formatVND(pricing.baseAmount)}
              />
              <ShopRow
                label="Ưu đãi thời hạn / gói"
                value={
                  pricing.membershipDiscount
                    ? `-${formatVND(pricing.membershipDiscount)}`
                    : formatVND(0)
                }
              />
              {pricing.voucherDiscount > 0 ? (
                <ShopRow
                  label={`Voucher (${appliedVoucher?.code})`}
                  value={`-${formatVND(pricing.voucherDiscount)}`}
                />
              ) : null}
              <ShopRow label="Phí" value={formatVND(pricing.fees)} />
              <div style={{ height: 1, backgroundColor: '#2c3133' }} />
              <ShopRow label="Tổng thanh toán" value={formatVND(pricing.finalAmount)} />
              <p className="qa-muted" style={{ margin: 0, fontSize: 12 }}>
                Chỉ tạo đơn chờ thanh toán, chưa kích hoạt gói.
              </p>
            </section>

            <label
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
                cursor: 'pointer',
                fontSize: 13,
                color: C.muted,
                lineHeight: 1.5,
              }}
            >
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                style={{ width: 18, height: 18, marginTop: 2, accentColor: C.lime }}
              />
              <span>
                Tôi xác nhận đồng ý với Điều khoản dịch vụ, quy chế phòng tập QA-Gym và điều khoản kích hoạt gói tập tự động.
              </span>
            </label>
            {errors.terms ? <p className="qa-error-text">{errors.terms}</p> : null}
            {errors.submit ? (
              <p className="qa-banner-error" role="alert">
                {errors.submit}
              </p>
            ) : null}
          </div>
        )}
      </main>

      {pricing ? (
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 35,
            backgroundColor: 'rgba(17, 19, 22, 0.96)',
            borderTop: '1px solid #2c3133',
            padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div
            style={{
              maxWidth: 560,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ color: C.muted, fontSize: 10, fontWeight: 800 }}>
                TỔNG CẦN THANH TOÁN
              </div>
              <div
                className="qa-tabular"
                style={{ color: C.lime, fontSize: 18, fontWeight: 800 }}
              >
                {formatVND(pricing.finalAmount)}
              </div>
            </div>
            <button
              type="button"
              className="qa-btn-primary"
              style={{ width: 'auto', minWidth: 180 }}
              disabled={submitting}
              onClick={() => void submit()}
            >
              {submitting ? 'ĐANG TẠO ĐƠN...' : 'TIẾN HÀNH THANH TOÁN'}
            </button>
          </div>
        </div>
      ) : null}

      <ModalDialog
        open={dateModalMode !== 'closed'}
        title={dateModalMode === 'custom' ? 'Chọn ngày kích hoạt' : 'Ngày kích hoạt'}
        onClose={() => setDateModalMode('closed')}
      >
        {dateModalMode === 'preset' ? (
          <div style={{ display: 'grid', gap: 10 }}>
            {presetDates.map((d) => (
              <button
                key={d.label}
                type="button"
                className="qa-btn-choice"
                data-selected={activationDate === d.value ? 'true' : undefined}
                onClick={() => {
                  setActivationDate(d.value);
                  setDateModalMode('closed');
                }}
              >
                {d.label} ({d.value})
              </button>
            ))}
            <button
              type="button"
              className="qa-btn-secondary"
              onClick={() => setDateModalMode('custom')}
            >
              Tùy chọn ngày trong 30 ngày tới
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 8, maxHeight: 360, overflowY: 'auto' }}>
            {customDates.map((d) => (
              <button
                key={d.value}
                type="button"
                className="qa-btn-choice"
                data-selected={activationDate === d.value ? 'true' : undefined}
                onClick={() => {
                  setActivationDate(d.value);
                  setDateModalMode('closed');
                }}
              >
                {d.label} ({d.value})
              </button>
            ))}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
