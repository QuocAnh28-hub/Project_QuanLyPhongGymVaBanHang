import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import BackendImage from '@/components/BackendImage';
import { SubPageHeader } from '@/components/SubPageHeader';
import { DEFAULT_PRODUCT_IMAGE } from '@/constants/shop-image';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { formatPrice, getShopProduct, updateCart, type ShopProduct } from '@/lib/shop-api';

type ProductDetail = ShopProduct & { TenDanhMuc: string };

export default function ProductDetailPage() {
  usePageTitle('Chi tiết sản phẩm');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const busy = useRef(false);

  const id = Number(params.get('productId'));
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setProduct(await getShopProduct(id));
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Không tải được sản phẩm.'
      );
      setProduct(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, reload]);

  const canBuy = product?.TrangThai === 'ACTIVE' && !adding;

  async function add(goToCart: boolean) {
    if (!user?.accountId) {
      navigate('/login');
      return;
    }
    if (!product || !canBuy || busy.current) return;
    busy.current = true;
    setAdding(true);
    setNotice('');
    try {
      await updateCart(user.accountId, product.SanPhamID, quantity);
      if (goToCart) {
        navigate('/cart');
      } else {
        setNotice(`Đã thêm ${quantity} sản phẩm vào giỏ hàng.`);
      }
    } catch (caught) {
      setNotice(
        caught instanceof Error ? caught.message : 'Không thêm được sản phẩm.'
      );
    } finally {
      busy.current = false;
      setAdding(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#101210' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540, paddingBottom: 120 }}>
        <SubPageHeader
          title="CHI TIẾT SẢN PHẨM"
          fallbackTo="/product"
          rightSlot={
            <button
              type="button"
              className="qa-icon-btn"
              aria-label="Mở giỏ hàng"
              onClick={() => navigate('/cart')}
            >
              <AppIcon name="shopping-cart" size={18} color="#d9ff00" />
            </button>
          }
        />

        {loading ? (
          <p className="qa-muted">Đang tải thông tin sản phẩm...</p>
        ) : error || !product ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <p className="qa-error-text">{error || 'Không tìm thấy sản phẩm.'}</p>
            <button
              type="button"
              className="qa-btn-secondary"
              onClick={() => setReload((v) => v + 1)}
            >
              Thử lại
            </button>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            <div
              style={{
                borderRadius: 18,
                backgroundColor: '#1e2220',
                padding: 18,
                height: 260,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <BackendImage
                value={product.HinhAnh}
                fallback={DEFAULT_PRODUCT_IMAGE}
                alt={product.TenSanPham}
                fetchPriority="high"
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="qa-chip">{product.TenDanhMuc}</span>
              <span
                className="qa-chip"
                data-active={product.TrangThai === 'ACTIVE' ? 'true' : undefined}
              >
                {product.TrangThai === 'ACTIVE' ? 'CÒN HÀNG' : 'HẾT HÀNG'}
              </span>
            </div>

            <h1 className="qa-h1" style={{ fontSize: 22 }}>
              {product.TenSanPham}
            </h1>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <strong
                className="qa-tabular"
                style={{ color: '#d9ff00', fontSize: 24, fontWeight: 800 }}
              >
                {formatPrice(product.GiaBan)}
              </strong>
              <span className="qa-muted">Đơn vị: {product.DonViTinh}</span>
            </div>

            <section className="qa-card" style={{ display: 'grid', gap: 8 }}>
              <div className="qa-kicker">MÔ TẢ SẢN PHẨM</div>
              <p className="qa-muted" style={{ margin: 0, fontSize: 14 }}>
                {product.MoTa || 'Thông tin sản phẩm đang được cập nhật.'}
              </p>
            </section>

            <section
              className="qa-card"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <span style={{ fontWeight: 700, fontSize: 14 }}>Số lượng</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button
                  type="button"
                  className="qa-icon-btn"
                  aria-label="Giảm số lượng"
                  disabled={!canBuy || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                >
                  −
                </button>
                <span className="qa-tabular" style={{ minWidth: 28, textAlign: 'center', fontWeight: 800 }}>
                  {quantity}
                </span>
                <button
                  type="button"
                  className="qa-icon-btn"
                  aria-label="Tăng số lượng"
                  disabled={!canBuy || quantity >= 99}
                  onClick={() => setQuantity((q) => Math.min(99, q + 1))}
                >
                  +
                </button>
              </div>
            </section>

            <div className="qa-card-low" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="qa-muted">
                Thành tiền ({quantity} {product.DonViTinh})
              </span>
              <strong className="qa-tabular" style={{ color: '#d9ff00', fontSize: 18 }}>
                {formatPrice(product.GiaBan * quantity)}
              </strong>
            </div>

            {notice ? (
              <p className="qa-banner-success" role="status" aria-live="polite" style={{ margin: 0 }}>
                {notice}
              </p>
            ) : null}
          </div>
        )}
      </main>

      {product ? (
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
              gap: 10,
            }}
          >
            <button
              type="button"
              className="qa-btn-secondary"
              aria-label="Thêm vào giỏ hàng"
              disabled={!canBuy}
              onClick={() => void add(false)}
              style={{ width: 56, flexShrink: 0 }}
            >
              <AppIcon name="shopping-cart" size={20} color="#d9ff00" />
            </button>
            <button
              type="button"
              className="qa-btn-primary"
              disabled={!canBuy}
              onClick={() => void add(true)}
            >
              {product.TrangThai !== 'ACTIVE'
                ? 'HẾT HÀNG'
                : adding
                  ? 'ĐANG THÊM...'
                  : 'THÊM & XEM GIỎ HÀNG'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
