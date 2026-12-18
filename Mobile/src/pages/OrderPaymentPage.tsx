import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import BackendImage from '@/components/BackendImage';
import { QrCodeView } from '@/components/QrCodeView';
import { ShopButton, ShopPage, ShopRow } from '@/components/ShopCheckoutUi';
import { DEFAULT_PRODUCT_IMAGE } from '@/constants/shop-image';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  getShopOrder,
  orderStatus,
  paymentStatus,
  type ShopOrder,
} from '@/lib/checkout-api';
import { copyToClipboard } from '@/lib/clipboard';
import { formatPrice } from '@/lib/shop-api';

export default function OrderPaymentPage() {
  usePageTitle('Thanh toán đơn hàng');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const accountId = user?.accountId;
  const id = Number(params.get('orderId'));

  const [order, setOrder] = useState<ShopOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!accountId || !Number.isSafeInteger(id) || id <= 0) {
      setOrder(null);
      setError('Đơn hàng không hợp lệ.');
      setLoading(false);
      return null;
    }
    setError('');
    try {
      const data = await getShopOrder(accountId, id);
      setOrder(data);
      return data;
    } catch (caught) {
      setOrder(null);
      setError(
        caught instanceof Error ? caught.message : 'Không tải được đơn hàng.'
      );
      return null;
    } finally {
      setLoading(false);
    }
  }, [accountId, id]);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function cycle() {
      const data = await load();
      if (active && data?.TrangThaiThanhToan === 'PENDING') {
        timer = setTimeout(() => {
          void cycle();
        }, 5000);
      }
    }

    void cycle();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  const paid = order?.TrangThaiThanhToan === 'SUCCESS';
  const cancelled = order?.TrangThai === 'CANCELLED';
  const pending = Boolean(order && order.TrangThaiThanhToan === 'PENDING' && !cancelled);
  const transferContent = order ? `QAGYM DH${order.DonHangID} TT${order.ThanhToanID}` : '';

  return (
    <ShopPage title="THANH TOÁN ĐƠN HÀNG">
      {loading ? (
        <p className="qa-muted">Đang tải thông tin đơn hàng...</p>
      ) : error || !order ? (
        <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
          <p className="qa-error-text">{error || 'Không tải được đơn hàng.'}</p>
          <ShopButton title="Tải lại trạng thái" onPress={() => void load()} />
          <ShopButton
            title="Xem đơn hàng của tôi"
            secondary
            onPress={() => navigate('/orders', { replace: true })}
          />
        </div>
      ) : (
        <>
          <section className="qa-card" style={{ display: 'grid', gap: 8 }}>
            <h2 className="qa-h2">
              {paid
                ? 'Thanh toán thành công'
                : paymentStatus[order.TrangThaiThanhToan] || order.TrangThaiThanhToan}
            </h2>
            <p className="qa-muted" style={{ margin: 0 }}>
              {paid
                ? `Đã ghi nhận thanh toán và lập hóa đơn. Đơn hàng: ${
                    orderStatus[order.TrangThai] || order.TrangThai
                  }`
                : pending
                  ? 'Đơn hàng đã được lưu. Vui lòng hoàn tất thanh toán theo phương thức đã chọn.'
                  : `Đơn hàng: ${orderStatus[order.TrangThai] || order.TrangThai}`}
            </p>
          </section>

          {pending &&
          !order.paymentBlockReason &&
          order.PhuongThucThanhToan === 'CHUYEN_KHOAN' ? (
            <section className="qa-card" style={{ display: 'grid', gap: 12 }}>
              {order.transfer ? (
                <>
                  <QrCodeView
                    value={order.transfer.qrPayload}
                    size={240}
                    backgroundColor="#ffffff"
                    color="#000000"
                    ariaLabel="Mã VietQR thanh toán đơn hàng"
                  />
                  <ShopRow label="Số tài khoản" value={order.transfer.accountNo} />
                  <ShopRow label="Người nhận" value={order.transfer.accountName} />
                  <ShopRow label="Nội dung chuyển khoản" value={transferContent} />
                  <ShopButton
                    title="Sao chép nội dung"
                    secondary
                    onPress={async () => {
                      const ok = await copyToClipboard(transferContent);
                      setNotice(
                        ok
                          ? 'Đã sao chép nội dung chuyển khoản.'
                          : 'Không sao chép được. Vui lòng nhập nội dung hiển thị bên dưới.'
                      );
                    }}
                  />
                  {notice ? (
                    <p className="qa-banner-success" role="status" style={{ margin: 0 }}>
                      {notice}
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="qa-banner-error" style={{ margin: 0 }}>
                  Chưa cấu hình tài khoản nhận tiền. Vui lòng liên hệ nhân viên QA-Gym trước khi chuyển khoản.
                </p>
              )}
            </section>
          ) : null}

          {order.paymentBlockReason ? (
            <p className="qa-banner-error" style={{ margin: 0 }}>
              {order.paymentBlockReason}
            </p>
          ) : null}

          {pending && !order.paymentBlockReason && order.PhuongThucThanhToan === 'TIEN_MAT' ? (
            <div className="qa-card-low">
              <p className="qa-muted" style={{ margin: 0 }}>
                {order.CachNhan === 'PICKUP'
                  ? 'Thanh toán tại quầy QA-Gym và cung cấp mã đơn hàng.'
                  : 'Thanh toán bằng tiền mặt khi nhận hàng. Nhân viên sẽ xác nhận sau khi thu tiền.'}
              </p>
            </div>
          ) : null}

          <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
            <ShopRow label="Mã đơn hàng" value={`#${order.DonHangID}`} />
            <ShopRow label="Mã thanh toán" value={`#${order.ThanhToanID}`} />
            {order.HoaDonID ? (
              <ShopRow label="Mã hóa đơn" value={`#${order.HoaDonID}`} />
            ) : null}
            <ShopRow
              label="Đơn hàng"
              value={orderStatus[order.TrangThai] || order.TrangThai}
            />
            <ShopRow
              label="Người nhận"
              value={`${order.TenNguoiNhan} · ${order.SoDienThoai}`}
            />
            <ShopRow
              label="Nhận hàng"
              value={
                order.CachNhan === 'PICKUP'
                  ? 'Tại QA-Gym'
                  : order.DiaChiGiaoHang || ''
              }
            />
            <ShopRow
              label="Phương thức"
              value={
                order.PhuongThucThanhToan === 'TIEN_MAT'
                  ? 'Tiền mặt'
                  : 'Chuyển khoản'
              }
            />
            <ShopRow
              label="Phí vận chuyển"
              value={formatPrice(Number(order.PhiVanChuyen))}
            />
            <ShopRow
              label="Tổng cộng"
              value={formatPrice(Number(order.TongTien))}
            />
            {order.GhiChu ? (
              <p className="qa-muted" style={{ margin: 0 }}>
                Ghi chú: {order.GhiChu}
              </p>
            ) : null}
          </section>

          <section className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <h2 className="qa-h2" style={{ fontSize: 16 }}>
              Chi tiết đơn hàng
            </h2>
            {order.items.map((item) => (
              <div
                key={item.SanPhamID}
                style={{ display: 'flex', alignItems: 'center', gap: 12 }}
              >
                <BackendImage
                  value={item.HinhAnh}
                  fallback={DEFAULT_PRODUCT_IMAGE}
                  alt={item.TenSanPham}
                  style={{ width: 52, height: 52, borderRadius: 8, objectFit: 'contain' }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ color: '#eff5e8', fontSize: 14, fontWeight: 600 }}>
                    {item.TenSanPham}
                  </div>
                  <div className="qa-muted" style={{ fontSize: 12 }}>
                    {item.SoLuong} × {formatPrice(Number(item.DonGia))}
                  </div>
                </div>
                <strong className="qa-tabular" style={{ color: '#d9ff00' }}>
                  {formatPrice(Number(item.ThanhTien))}
                </strong>
              </div>
            ))}
          </section>

          <div style={{ display: 'grid', gap: 10 }}>
            <ShopButton title="Tải lại trạng thái" onPress={() => void load()} />
            <ShopButton
              title="Xem đơn hàng của tôi"
              secondary
              onPress={() => navigate('/orders', { replace: true })}
            />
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
