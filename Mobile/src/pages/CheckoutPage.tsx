import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BackendImage from '@/components/BackendImage';
import {
  ShopButton,
  ShopField,
  ShopPage,
  ShopRow,
} from '@/components/ShopCheckoutUi';
import { DEFAULT_PRODUCT_IMAGE } from '@/constants/shop-image';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  checkoutStorageKey,
  createShopOrder,
  findCheckoutOrder,
  getCheckout,
  type CheckoutInput,
  type CheckoutPreview,
} from '@/lib/checkout-api';
import { readLocal, writeLocal } from '@/lib/local-store';
import { formatPrice, ShopApiError } from '@/lib/shop-api';

export default function CheckoutPage() {
  usePageTitle('Thanh toán đơn hàng');
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;
  const { user } = useAuth();
  const accountId = user?.accountId;

  const generation = useRef(0);
  const busy = useRef(false);

  const [preview, setPreview] = useState<CheckoutPreview | null>(null);
  const [attempt, setAttempt] = useState<CheckoutInput | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [delivery, setDelivery] = useState<'PICKUP' | 'DELIVERY'>('PICKUP');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<CheckoutInput['paymentMethod']>('CHUYEN_KHOAN');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const gen = ++generation.current;
    if (!accountId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      let draft: CheckoutInput | null = null;
      const rawDraft = await readLocal(checkoutStorageKey(accountId));
      if (rawDraft) {
        try {
          draft = JSON.parse(rawDraft) as CheckoutInput;
        } catch {
          await writeLocal(checkoutStorageKey(accountId), null);
        }
      }

      if (draft?.requestKey) {
        const existing = await findCheckoutOrder(accountId, draft.requestKey);
        if (gen !== generation.current) return;
        if (existing) {
          await writeLocal(checkoutStorageKey(accountId), null);
          navigateRef.current(`/order-payment?orderId=${existing.DonHangID}`, { replace: true });
          return;
        }
        setAttempt(draft);
        setName(draft.name);
        setPhone(draft.phone);
        setDelivery(draft.delivery);
        setAddress(draft.address);
        setNote(draft.note);
        setPaymentMethod(draft.paymentMethod);
      } else {
        setAttempt(null);
      }

      const data = await getCheckout(accountId);
      if (gen !== generation.current) return;
      setPreview(data);
      if (!draft) {
        setName(data.customer.HoTen || '');
        setPhone(data.customer.SoDienThoai || '');
        setAddress(data.customer.DiaChi || '');
        if (data.bankTransferAvailable === false) {
          setPaymentMethod('TIEN_MAT');
        }
      }
    } catch (caught) {
      if (gen === generation.current) {
        setError(
          caught instanceof Error ? caught.message : 'Không tải được thanh toán.'
        );
      }
    } finally {
      if (gen === generation.current) setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function submit() {
    if (!accountId || !preview || busy.current) return;

    const payload: CheckoutInput = attempt ?? {
      requestKey: preview.requestKey,
      cartVersion: preview.cartVersion,
      name: name.trim(),
      phone: phone.trim(),
      delivery,
      address: delivery === 'DELIVERY' ? address.trim() : '',
      note: note.trim(),
      paymentMethod,
    };

    if (!attempt) {
      if (
        payload.paymentMethod === 'CHUYEN_KHOAN' &&
        preview.bankTransferAvailable === false
      ) {
        setError(
          'Chưa cấu hình ngân hàng nhận tiền. Vui lòng chọn tiền mặt hoặc liên hệ QA-Gym.'
        );
        return;
      }
      if (
        payload.name.length < 2 ||
        !/^(0\d{9}|\+84\d{9})$/.test(payload.phone.replace(/\s/g, ''))
      ) {
        setError('Vui lòng nhập họ tên và số điện thoại hợp lệ.');
        return;
      }
      if (payload.delivery === 'DELIVERY' && payload.address.length < 10) {
        setError(
          'Vui lòng nhập đầy đủ địa chỉ giao hàng (ít nhất 10 ký tự).'
        );
        return;
      }
    }

    busy.current = true;
    setSaving(true);
    setError('');
    try {
      await writeLocal(checkoutStorageKey(accountId), JSON.stringify(payload));
      setAttempt(payload);
      const order = await createShopOrder(accountId, payload);
      await writeLocal(checkoutStorageKey(accountId), null);
      navigate(`/order-payment?orderId=${order.DonHangID}`, { replace: true });
    } catch (caught) {
      if (
        caught instanceof ShopApiError &&
        (caught.status === 400 || caught.status === 409)
      ) {
        try {
          const recovered = await findCheckoutOrder(accountId, payload.requestKey);
          await writeLocal(checkoutStorageKey(accountId), null);
          if (recovered) {
            navigate(`/order-payment?orderId=${recovered.DonHangID}`, {
              replace: true,
            });
            return;
          }
          setAttempt(null);
        } catch (recError) {
          setError(
            recError instanceof Error
              ? recError.message
              : 'Không kiểm tra được đơn hàng đang chờ.'
          );
          return;
        }
      }
      setError(
        caught instanceof Error ? caught.message : 'Không tạo được đơn hàng.'
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  async function unlockAndRefresh() {
    if (!accountId || busy.current) return;
    if (attempt) {
      busy.current = true;
      setSaving(true);
      try {
        const existing = await findCheckoutOrder(accountId, attempt.requestKey);
        await writeLocal(checkoutStorageKey(accountId), null);
        if (existing) {
          navigate(`/order-payment?orderId=${existing.DonHangID}`, {
            replace: true,
          });
          return;
        }
        setAttempt(null);
        await load();
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'Không kiểm tra được đơn hàng đang chờ.'
        );
      } finally {
        busy.current = false;
        setSaving(false);
      }
    } else {
      navigate('/cart', { replace: true });
    }
  }

  const locked = saving || !!attempt;
  const subtotal = Number(preview?.subtotal || 0);
  const shipping = delivery === 'DELIVERY' ? Number(preview?.shipping || 0) : 0;
  const total = subtotal + shipping;

  return (
    <ShopPage title="THANH TOÁN">
      <div style={{ color: '#a6b0a0', fontSize: 12 }}>
        Giỏ hàng → Thông tin đặt hàng → Thanh toán
      </div>

      {!accountId ? (
        <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
          <span className="qa-muted">Vui lòng đăng nhập để đặt hàng.</span>
          <ShopButton title="Đăng nhập để thanh toán" onPress={() => navigate('/login')} />
        </div>
      ) : loading ? (
        <p className="qa-muted">Đang tải thông tin thanh toán...</p>
      ) : !preview ? (
        <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
          <p className="qa-error-text">{error || 'Không tải được thanh toán.'}</p>
          <ShopButton title="Thử lại" onPress={() => void load()} />
          <ShopButton
            title="Quay lại giỏ hàng"
            secondary
            onPress={() => navigate('/cart', { replace: true })}
          />
        </div>
      ) : (
        <>
          <section className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <h2 className="qa-h2" style={{ fontSize: 16 }}>
              Thông tin người nhận
            </h2>
            <ShopField
              label="Họ tên"
              value={name}
              maxLength={100}
              disabled={locked}
              onChange={(e) => setName(e.target.value)}
            />
            <ShopField
              label="Số điện thoại"
              type="tel"
              inputMode="tel"
              value={phone}
              maxLength={20}
              disabled={locked}
              onChange={(e) => setPhone(e.target.value)}
            />
            <div style={{ display: 'grid', gap: 8 }}>
              <ShopButton
                title="Nhận tại QA-Gym"
                choice
                secondary={delivery !== 'PICKUP'}
                disabled={locked}
                onPress={() => setDelivery('PICKUP')}
              />
              <ShopButton
                title="Giao đến địa chỉ"
                choice
                secondary={delivery !== 'DELIVERY'}
                disabled={locked}
                onPress={() => setDelivery('DELIVERY')}
              />
            </div>
            {delivery === 'DELIVERY' ? (
              <ShopField
                label="Địa chỉ giao hàng"
                multiline
                value={address}
                maxLength={255}
                disabled={locked}
                onChange={(e) => setAddress(e.target.value)}
              />
            ) : null}
          </section>

          <section className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <h2 className="qa-h2" style={{ fontSize: 16 }}>
              Sản phẩm ({preview.items.length})
            </h2>
            {preview.items.map((item) => (
              <div
                key={item.SanPhamID}
                style={{ display: 'flex', alignItems: 'center', gap: 12 }}
              >
                <BackendImage
                  value={item.HinhAnh}
                  fallback={DEFAULT_PRODUCT_IMAGE}
                  alt={item.TenSanPham}
                  style={{ width: 54, height: 54, borderRadius: 8, objectFit: 'contain' }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ color: '#eff5e8', fontSize: 14, fontWeight: 600 }}>
                    {item.TenSanPham}
                  </div>
                  <div className="qa-muted" style={{ fontSize: 12 }}>
                    {item.SoLuong} × {formatPrice(Number(item.GiaBan))}
                  </div>
                </div>
              </div>
            ))}
          </section>

          <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
            <h2 className="qa-h2" style={{ fontSize: 16 }}>
              Phương thức thanh toán
            </h2>
            <ShopButton
              title="Chuyển khoản ngân hàng"
              choice
              secondary={paymentMethod !== 'CHUYEN_KHOAN'}
              disabled={locked}
              onPress={() => setPaymentMethod('CHUYEN_KHOAN')}
            />
            <ShopButton
              title={
                delivery === 'PICKUP'
                  ? 'Tiền mặt tại quầy'
                  : 'Tiền mặt khi nhận hàng'
              }
              choice
              secondary={paymentMethod !== 'TIEN_MAT'}
              disabled={locked}
              onPress={() => setPaymentMethod('TIEN_MAT')}
            />
            <ShopField
              label="Ghi chú (không bắt buộc)"
              multiline
              value={note}
              maxLength={500}
              disabled={locked}
              onChange={(e) => setNote(e.target.value)}
            />
            <p className="qa-muted" style={{ margin: 0, fontSize: 12 }}>
              Đơn hàng được lưu trước. Trạng thái đã thanh toán được cập nhật sau khi xác nhận đã thu tiền.
            </p>
          </section>

          <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
            <ShopRow label="Tiền hàng" value={formatPrice(subtotal)} />
            <ShopRow label="Phí vận chuyển" value={formatPrice(shipping)} />
            <div style={{ color: '#d9ff00', fontSize: 21, fontWeight: 800 }}>
              Tổng: {formatPrice(total)}
            </div>
          </section>

          {error ? (
            <p className="qa-banner-error" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          ) : null}

          <div style={{ display: 'grid', gap: 10 }}>
            <ShopButton
              title={
                saving
                  ? 'Đang tạo đơn hàng...'
                  : attempt
                    ? 'Thử lại yêu cầu đặt hàng'
                    : 'ĐẶT HÀNG & THANH TOÁN'
              }
              disabled={saving}
              onPress={() => void submit()}
            />
            {attempt ? (
              <ShopButton
                title="Kiểm tra lại giỏ hàng / sửa thông tin"
                secondary
                disabled={saving}
                onPress={() => void unlockAndRefresh()}
              />
            ) : (
              <ShopButton
                title="Quay lại giỏ hàng"
                secondary
                disabled={saving}
                onPress={() => navigate('/cart', { replace: true })}
              />
            )}
          </div>
        </>
      )}
    </ShopPage>
  );
}
