import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BackendImage from '@/components/BackendImage';
import { SubPageHeader } from '@/components/SubPageHeader';
import { DEFAULT_PRODUCT_IMAGE } from '@/constants/shop-image';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { checkoutStorageKey, getShopOrders, latestPendingOrder } from '@/lib/checkout-api';
import { readLocal } from '@/lib/local-store';
import { formatPrice, getCart, updateCart, type CartItem } from '@/lib/shop-api';

export default function CartPage() {
  usePageTitle('Giỏ hàng');
  const navigate = useNavigate();
  const { user } = useAuth();
  const accountId = user?.accountId;

  const generation = useRef(0);
  const busy = useRef(false);

  const [items, setItems] = useState<CartItem[]>([]);
  const [resumeOrder, setResumeOrder] = useState<number | null>(null);
  const [resumeError, setResumeError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const gen = ++generation.current;
    if (!accountId) {
      setItems([]);
      setResumeOrder(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    setResumeError('');

    const checkPendingPromise = (async () => {
      try {
        const draft = await readLocal(checkoutStorageKey(accountId));
        if (gen !== generation.current) return;
        if (draft) {
          setResumeOrder(0);
          return;
        }
        const orders = await getShopOrders(accountId);
        if (gen === generation.current) {
          setResumeOrder(latestPendingOrder(orders));
        }
      } catch (caught) {
        if (gen === generation.current) {
          setResumeError(
            caught instanceof Error
              ? caught.message
              : 'Không kiểm tra được đơn đang chờ thanh toán.'
          );
        }
      }
    })();

    const cartPromise = (async () => {
      try {
        const rows = await getCart(accountId);
        if (gen === generation.current) setItems(rows);
      } catch (caught) {
        if (gen === generation.current) {
          setError(
            caught instanceof Error ? caught.message : 'Không tải được giỏ hàng.'
          );
        }
      } finally {
        if (gen === generation.current) setLoading(false);
      }
    })();

    await Promise.all([checkPendingPromise, cartPromise]);
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function setQty(item: CartItem, quantity: number) {
    if (!accountId || busy.current) return;
    busy.current = true;
    setSaving(true);
    setNotice('');
    try {
      const next = await updateCart(accountId, item.SanPhamID, quantity, 'PUT');
      setItems(next);
    } catch (caught) {
      setNotice(
        caught instanceof Error ? caught.message : 'Không cập nhật được giỏ hàng.'
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const count = items.reduce((sum, item) => sum + item.SoLuong, 0);
  const total = items.reduce((sum, item) => sum + item.GiaBan * item.SoLuong, 0);
  const hasUnavailable = items.some(
    (item) =>
      item.TrangThai !== 'ACTIVE' || item.DanhMucTrangThai !== 'ACTIVE'
  );
  const canCheckout =
    !!accountId && !loading && !saving && !error && items.length > 0 && !hasUnavailable;

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#101210' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540, paddingBottom: 130 }}>
        <SubPageHeader title={`GIỎ HÀNG (${count})`} fallbackTo="/product" />

        {resumeOrder !== null ? (
          <button
            type="button"
            onClick={() =>
              resumeOrder === 0
                ? navigate('/checkout')
                : navigate(`/order-payment?orderId=${resumeOrder}`)
            }
            style={{
              width: '100%',
              padding: 14,
              marginBottom: 14,
              borderRadius: 12,
              border: '1px solid #52652d',
              backgroundColor: '#20271b',
              textAlign: 'left',
              display: 'grid',
              gap: 4,
            }}
          >
            <strong style={{ color: '#c3f400', fontSize: 14 }}>
              Tiếp tục thanh toán{resumeOrder > 0 ? ` đơn #${resumeOrder}` : ''}
            </strong>
            <span style={{ color: '#adb89d', fontSize: 12 }}>
              Mở lại thanh toán đang dang dở
            </span>
          </button>
        ) : null}

        {resumeError ? (
          <button
            type="button"
            className="qa-banner-error"
            onClick={() => void load()}
            style={{ width: '100%', textAlign: 'left', marginBottom: 12 }}
          >
            {resumeError} Bấm để kiểm tra lại.
          </button>
        ) : null}

        {!accountId ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <p className="qa-muted" style={{ margin: 0 }}>
              Vui lòng đăng nhập để xem giỏ hàng.
            </p>
            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => navigate('/login')}
            >
              Đăng nhập để xem giỏ hàng
            </button>
          </div>
        ) : error ? (
          <div className="qa-banner-error" style={{ display: 'grid', gap: 8 }}>
            <span>{error}</span>
            <button
              type="button"
              className="qa-btn-secondary"
              style={{ width: 'auto', minHeight: 38, justifySelf: 'start' }}
              onClick={() => void load()}
            >
              Thử lại
            </button>
          </div>
        ) : loading ? (
          <p className="qa-muted">Đang tải giỏ hàng...</p>
        ) : items.length === 0 ? (
          <div className="qa-card" style={{ display: 'grid', gap: 14, textAlign: 'center' }}>
            <p className="qa-muted" style={{ margin: 0 }}>
              Giỏ hàng của bạn đang trống.
            </p>
            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => navigate('/product')}
            >
              TIẾP TỤC MUA SẮM
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {notice ? (
              <p className="qa-banner-error" role="status" style={{ margin: 0 }}>
                {notice}
              </p>
            ) : null}

            {hasUnavailable ? (
              <p className="qa-banner-error" style={{ margin: 0 }}>
                Vui lòng xóa sản phẩm hết hàng hoặc ngừng bán trước khi thanh toán.
              </p>
            ) : null}

            {items.map((item) => {
              const available =
                item.TrangThai === 'ACTIVE' && item.DanhMucTrangThai === 'ACTIVE';
              return (
                <article
                  key={item.SanPhamID}
                  className="qa-card"
                  style={{ display: 'flex', gap: 12, alignItems: 'center' }}
                >
                  <button
                    type="button"
                    aria-label={`Xem ${item.TenSanPham}`}
                    onClick={() => navigate(`/product-detail?productId=${item.SanPhamID}`)}
                    style={{
                      padding: 0,
                      border: 0,
                      backgroundColor: '#141a1c',
                      borderRadius: 10,
                      overflow: 'hidden',
                      flexShrink: 0,
                    }}
                  >
                    <BackendImage
                      value={item.HinhAnh}
                      fallback={DEFAULT_PRODUCT_IMAGE}
                      alt={item.TenSanPham}
                      style={{ width: 72, height: 72, objectFit: 'contain' }}
                    />
                  </button>

                  <div style={{ flex: 1, display: 'grid', gap: 6 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ color: '#eff5e8', fontSize: 14 }}>
                        {item.TenSanPham}
                      </strong>
                      <button
                        type="button"
                        aria-label={`Xóa ${item.TenSanPham}`}
                        disabled={saving}
                        onClick={() => void setQty(item, 0)}
                        style={{
                          background: 'transparent',
                          border: 0,
                          color: '#ff9f9f',
                          fontSize: 18,
                          fontWeight: 700,
                          minWidth: 28,
                          minHeight: 28,
                        }}
                      >
                        ×
                      </button>
                    </div>

                    {!available ? (
                      <span style={{ color: '#ff9f9f', fontSize: 12, fontWeight: 700 }}>
                        Sản phẩm không còn bán
                      </span>
                    ) : null}

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span className="qa-tabular" style={{ color: '#d9ff00', fontWeight: 800 }}>
                        {formatPrice(item.GiaBan)}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                          type="button"
                          className="qa-icon-btn"
                          style={{ minWidth: 34, minHeight: 34 }}
                          aria-label={`Giảm số lượng ${item.TenSanPham}`}
                          disabled={saving || item.SoLuong <= 1}
                          onClick={() => void setQty(item, item.SoLuong - 1)}
                        >
                          −
                        </button>
                        <span className="qa-tabular" style={{ minWidth: 22, textAlign: 'center' }}>
                          {item.SoLuong}
                        </span>
                        <button
                          type="button"
                          className="qa-icon-btn"
                          style={{ minWidth: 34, minHeight: 34 }}
                          aria-label={`Tăng số lượng ${item.TenSanPham}`}
                          disabled={saving || item.SoLuong >= 99 || !available}
                          onClick={() => void setQty(item, item.SoLuong + 1)}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}

            <div className="qa-card-low" style={{ display: 'grid', gap: 4 }}>
              <strong style={{ fontSize: 13 }}>
                TỔNG TIỀN ĐƠN HÀNG ({count} sản phẩm)
              </strong>
              <span className="qa-muted" style={{ fontSize: 12 }}>
                Phí vận chuyển được tính tại trang thanh toán.
              </span>
            </div>

            <button
              type="button"
              className="qa-btn-secondary"
              onClick={() => navigate('/product')}
            >
              TIẾP TỤC MUA SẮM
            </button>
          </div>
        )}
      </main>

      {accountId && items.length > 0 ? (
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 35,
            backgroundColor: 'rgba(16, 18, 16, 0.96)',
            borderTop: '1px solid #293134',
            padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div
            style={{
              maxWidth: 540,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div className="qa-muted" style={{ fontSize: 11 }}>
                Tổng tiền đơn hàng
              </div>
              <div className="qa-tabular" style={{ color: '#d9ff00', fontSize: 18, fontWeight: 800 }}>
                {loading || error ? '—' : formatPrice(total)}
              </div>
              <div className="qa-muted" style={{ fontSize: 11 }}>
                Chưa gồm phí vận chuyển
              </div>
            </div>
            <button
              type="button"
              className="qa-btn-primary"
              style={{ width: 'auto', minWidth: 168 }}
              disabled={!canCheckout}
              onClick={() => navigate('/checkout')}
            >
              THANH TOÁN NGAY
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
