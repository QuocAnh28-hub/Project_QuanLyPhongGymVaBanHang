import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '@/components/AppHeader';
import { AppIcon } from '@/components/AppIcon';
import BackendImage from '@/components/BackendImage';
import { DEFAULT_PRODUCT_IMAGE } from '@/constants/shop-image';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  formatPrice,
  getCatalog,
  searchKey,
  updateCart,
  type ShopCategory,
  type ShopProduct,
} from '@/lib/shop-api';

const SORT_LABELS = ['Mới nhất', 'Giá tăng dần', 'Giá giảm dần'] as const;

export default function ProductPage() {
  usePageTitle('Cửa hàng');
  const navigate = useNavigate();
  const { user } = useAuth();
  const searchInputId = useId();
  const busy = useRef(false);

  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [categoryId, setCategoryId] = useState(0);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(0);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [adding, setAdding] = useState<number | null>(null);
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const catalog = await getCatalog();
      setProducts(catalog.products);
      setCategories(catalog.categories);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Không tải được danh sách sản phẩm.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, reload]);

  async function addToCart(product: ShopProduct) {
    if (!user?.accountId) {
      navigate('/login');
      return;
    }
    if (busy.current || product.TrangThai !== 'ACTIVE') return;
    busy.current = true;
    setAdding(product.SanPhamID);
    try {
      await updateCart(user.accountId, product.SanPhamID, 1);
      setNotice(`Đã thêm ${product.TenSanPham} vào giỏ hàng.`);
    } catch (caught) {
      setNotice(
        caught instanceof Error ? caught.message : 'Không thêm được sản phẩm.'
      );
    } finally {
      busy.current = false;
      setAdding(null);
    }
  }

  const query = searchKey(search.trim());
  const visible = products
    .filter((item) => !categoryId || item.DanhMucID === categoryId)
    .filter((item) => !availableOnly || item.TrangThai === 'ACTIVE')
    .filter(
      (item) =>
        !query ||
        searchKey(`${item.TenSanPham} ${item.MoTa || ''}`).includes(query)
    )
    .sort((a, b) =>
      sort === 1
        ? a.GiaBan - b.GiaBan
        : sort === 2
          ? b.GiaBan - a.GiaBan
          : b.SanPhamID - a.SanPhamID
    );

  return (
    <div>
      <AppHeader />

      <section style={{ marginBottom: 16 }}>
        <div className="qa-kicker" style={{ marginBottom: 6 }}>
          QA-GYM PRO SHOP
        </div>
        <h1 className="qa-h1" style={{ marginBottom: 6 }}>
          Cửa hàng &amp; Dinh dưỡng
        </h1>
        <p className="qa-muted" style={{ margin: 0 }}>
          Thực phẩm bổ sung và phụ kiện tập luyện
        </p>
      </section>

      <search style={{ marginBottom: 14, display: 'block' }}>
        <label htmlFor={searchInputId} className="qa-sr-only">
          Tìm sản phẩm
        </label>
        <div className="qa-input-wrap" style={{ backgroundColor: '#292d30' }}>
          <AppIcon name="search" size={16} color="#a8b09f" />
          <input
            id={searchInputId}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm sản phẩm..."
            aria-label="Tìm sản phẩm"
            className="qa-input"
          />
        </div>
      </search>

      <div className="qa-hscroll" style={{ marginBottom: 12 }}>
        <button
          type="button"
          className="qa-chip"
          aria-pressed={categoryId === 0}
          onClick={() => setCategoryId(0)}
        >
          Tất cả ({products.length})
        </button>
        {categories.map((cat) => (
          <button
            key={cat.DanhMucID}
            type="button"
            className="qa-chip"
            aria-pressed={categoryId === cat.DanhMucID}
            onClick={() => setCategoryId(cat.DanhMucID)}
          >
            {cat.TenDanhMuc}
          </button>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="qa-chip"
            aria-pressed={availableOnly}
            onClick={() => setAvailableOnly((prev) => !prev)}
          >
            {availableOnly ? '☑' : '☐'} Chỉ còn hàng
          </button>
          <button
            type="button"
            className="qa-chip"
            onClick={() => setSort((prev) => (prev + 1) % 3)}
          >
            ↕ {SORT_LABELS[sort]}
          </button>
        </div>
        <span className="qa-muted" style={{ fontSize: 12 }}>
          {visible.length} sản phẩm
        </span>
      </div>

      {notice ? (
        <p className="qa-banner-success" role="status" aria-live="polite" style={{ margin: '0 0 14px' }}>
          {notice}
        </p>
      ) : null}

      {error ? (
        <div className="qa-banner-error" style={{ marginBottom: 14, display: 'grid', gap: 8 }}>
          <span>{error}</span>
          <button
            type="button"
            className="qa-btn-secondary"
            style={{ width: 'auto', minHeight: 38, justifySelf: 'start' }}
            onClick={() => setReload((value) => value + 1)}
          >
            Thử lại
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="qa-muted">Đang tải sản phẩm...</p>
      ) : visible.length === 0 ? (
        <p className="qa-muted">Không tìm thấy sản phẩm phù hợp.</p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 12,
          }}
        >
          {visible.map((p) => {
            const outOfStock = p.TrangThai === 'OUT_OF_STOCK';
            return (
              <article
                key={p.SanPhamID}
                style={{
                  borderRadius: 16,
                  backgroundColor: '#1d211f',
                  border: '1px solid #2c3133',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                <button
                  type="button"
                  aria-label={`Xem chi tiết ${p.TenSanPham}`}
                  onClick={() => navigate(`/product-detail?productId=${p.SanPhamID}`)}
                  style={{
                    background: 'transparent',
                    border: 0,
                    padding: 0,
                    textAlign: 'left',
                    display: 'grid',
                    flex: 1,
                  }}
                >
                  <div
                    style={{
                      position: 'relative',
                      backgroundColor: '#252a26',
                      height: 150,
                      padding: 10,
                    }}
                  >
                    <BackendImage
                      value={p.HinhAnh}
                      fallback={DEFAULT_PRODUCT_IMAGE}
                      alt={p.TenSanPham}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                    />
                    {outOfStock ? (
                      <span
                        style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          padding: '3px 8px',
                          borderRadius: 9999,
                          backgroundColor: '#caff00',
                          color: '#182000',
                          fontSize: 10,
                          fontWeight: 800,
                        }}
                      >
                        HẾT HÀNG
                      </span>
                    ) : null}
                  </div>
                  <div style={{ padding: '12px 12px 6px', display: 'grid', gap: 4 }}>
                    <h2
                      style={{
                        margin: 0,
                        fontSize: 14,
                        fontWeight: 700,
                        color: '#eff5e8',
                        lineHeight: 1.35,
                      }}
                    >
                      {p.TenSanPham}
                    </h2>
                    <p
                      className="qa-muted"
                      style={{
                        margin: 0,
                        fontSize: 12,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {p.MoTa || p.DonViTinh}
                    </p>
                  </div>
                </button>

                <div
                  style={{
                    padding: '8px 12px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <span
                    className="qa-tabular"
                    style={{ color: '#d9ff00', fontSize: 14, fontWeight: 800 }}
                  >
                    {formatPrice(p.GiaBan)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Thêm ${p.TenSanPham} vào giỏ`}
                    disabled={adding !== null || p.TrangThai !== 'ACTIVE'}
                    onClick={() => void addToCart(p)}
                    style={{
                      minWidth: 40,
                      minHeight: 40,
                      borderRadius: 10,
                      border: 0,
                      backgroundColor: '#caff00',
                      color: '#182000',
                      fontSize: 18,
                      fontWeight: 900,
                      opacity: adding !== null || p.TrangThai !== 'ACTIVE' ? 0.45 : 1,
                    }}
                  >
                    {adding === p.SanPhamID ? '…' : '+'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
