import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BackendImage from '@/components/BackendImage';
import { ShopButton, ShopField, ShopPage } from '@/components/ShopCheckoutUi';
import { DEFAULT_PRODUCT_IMAGE } from '@/constants/shop-image';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  getShopOrders,
  orderStatus,
  paymentStatus,
  type ShopOrder,
} from '@/lib/checkout-api';
import { formatPrice, searchKey } from '@/lib/shop-api';

type OrderRow = Omit<ShopOrder, 'demoEnabled' | 'transfer'>;

export default function OrdersPage() {
  usePageTitle('Đơn hàng của tôi');
  const navigate = useNavigate();
  const { user } = useAuth();
  const accountId = user?.accountId;

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [search, setSearch] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!accountId) {
      setOrders([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setOrders(await getShopOrders(accountId));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Không tải được danh sách đơn hàng.'
      );
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const query = searchKey(search.trim().replace(/^#/, ''));
  const filtered = orders
    .filter(
      (order) =>
        !pendingOnly ||
        (order.TrangThai === 'PENDING' && order.TrangThaiThanhToan === 'PENDING')
    )
    .filter((order) => {
      if (!query) return true;
      const itemText = order.items.map((i) => i.TenSanPham).join(' ');
      return (
        String(order.DonHangID).includes(query) ||
        searchKey(itemText).includes(query)
      );
    });

  return (
    <ShopPage title="ĐƠN HÀNG CỦA TÔI">
      {!accountId ? (
        <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
          <span className="qa-muted">Vui lòng đăng nhập để xem đơn hàng.</span>
          <ShopButton title="Đăng nhập" onPress={() => navigate('/login')} />
        </div>
      ) : (
        <>
          <search>
            <ShopField
              label="Tìm đơn hàng"
              type="search"
              placeholder="Mã đơn hoặc tên sản phẩm…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </search>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <ShopButton
              title="Tất cả đơn"
              choice
              secondary={pendingOnly}
              onPress={() => setPendingOnly(false)}
            />
            <ShopButton
              title="Chờ thanh toán"
              choice
              secondary={!pendingOnly}
              onPress={() => setPendingOnly(true)}
            />
          </div>

          {error ? <p className="qa-error-text">{error}</p> : null}

          {loading ? (
            <p className="qa-muted">Đang tải đơn hàng...</p>
          ) : filtered.length === 0 ? (
            <p className="qa-muted">Chưa có đơn hàng phù hợp.</p>
          ) : (
            <div style={{ display: 'grid', gap: 12 }}>
              {filtered.map((order) => {
                const isPending =
                  order.TrangThai === 'PENDING' &&
                  order.TrangThaiThanhToan === 'PENDING';
                const totalItems = order.items.reduce(
                  (sum, item) => sum + item.SoLuong,
                  0
                );
                return (
                  <article key={order.DonHangID} className="qa-card" style={{ display: 'grid', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong className="qa-tabular" style={{ color: '#d9ff00' }}>
                        Đơn #{order.DonHangID}
                      </strong>
                      <span className="qa-chip">
                        {orderStatus[order.TrangThai] || order.TrangThai}
                      </span>
                    </div>

                    <div className="qa-muted" style={{ fontSize: 12 }}>
                      {paymentStatus[order.TrangThaiThanhToan] ||
                        order.TrangThaiThanhToan}{' '}
                      · {totalItems} sản phẩm ·{' '}
                      {order.CachNhan === 'PICKUP'
                        ? 'Nhận tại quầy'
                        : 'Giao tận nơi'}
                    </div>

                    {order.items.slice(0, 2).map((item) => (
                      <div
                        key={item.SanPhamID}
                        style={{ display: 'flex', alignItems: 'center', gap: 10 }}
                      >
                        <BackendImage
                          value={item.HinhAnh}
                          fallback={DEFAULT_PRODUCT_IMAGE}
                          alt={item.TenSanPham}
                          style={{
                            width: 46,
                            height: 46,
                            borderRadius: 8,
                            objectFit: 'contain',
                          }}
                        />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontSize: 13, color: '#eff5e8' }}>
                            {item.TenSanPham}
                          </div>
                          <div className="qa-muted" style={{ fontSize: 11 }}>
                            ×{item.SoLuong}
                          </div>
                        </div>
                      </div>
                    ))}

                    {order.items.length > 2 ? (
                      <span className="qa-muted" style={{ fontSize: 12 }}>
                        + {order.items.length - 2} sản phẩm khác · Xem trong chi tiết đơn
                      </span>
                    ) : null}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                      <span className="qa-muted">Tổng thanh toán</span>
                      <strong className="qa-tabular" style={{ color: '#d9ff00', fontSize: 16 }}>
                        {formatPrice(Number(order.TongTien))}
                      </strong>
                    </div>

                    <ShopButton
                      title={
                        isPending
                          ? 'Tiếp tục thanh toán'
                          : order.HoaDonID
                            ? 'Xem chi tiết / hóa đơn'
                            : 'Xem chi tiết đơn'
                      }
                      onPress={() =>
                        navigate(`/order-payment?orderId=${order.DonHangID}`)
                      }
                    />
                  </article>
                );
              })}
            </div>
          )}

          <div style={{ display: 'grid', gap: 10 }}>
            <ShopButton title="Tải lại đơn hàng" secondary onPress={() => void load()} />
            <ShopButton
              title="Tiếp tục mua sắm"
              secondary
              onPress={() => navigate('/product', { replace: true })}
            />
          </div>
        </>
      )}
    </ShopPage>
  );
}
