import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { getTransactionHistory, type Transaction } from '@/lib/transaction-api';

const statusText: Record<string, string> = {
  PENDING: 'Đang chờ',
  SUCCESS: 'Thanh toán thành công',
  FAILED: 'Thanh toán thất bại',
  CANCELLED: 'Đã hủy',
  CONFIRMED: 'Đã xác nhận',
  PROCESSING: 'Đang xử lý',
  COMPLETED: 'Đã hoàn tất đơn',
};

const methodText: Record<string, string> = {
  TIEN_MAT: 'Tiền mặt',
  CHUYEN_KHOAN: 'Chuyển khoản',
  THE: 'Thẻ',
};

export default function TransactionHistoryPage() {
  usePageTitle('Lịch sử giao dịch');
  const navigate = useNavigate();
  const { user } = useAuth();
  const accountId = user?.accountId;

  const [rows, setRows] = useState<Transaction[] | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'PACKAGE' | 'PRODUCT_ORDER'>('ALL');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!accountId) {
      setRows([]);
      return;
    }
    setError('');
    try {
      setRows(await getTransactionHistory(accountId));
    } catch {
      setError('Không tải được lịch sử giao dịch.');
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const list = (rows || []).filter((item) => filter === 'ALL' || item.type === filter);

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0d1011' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader title="LỊCH SỬ GIAO DỊCH" fallbackTo="/profile" />

        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {(
            [
              ['ALL', 'Tất cả'],
              ['PACKAGE', 'Gói tập'],
              ['PRODUCT_ORDER', 'Sản phẩm'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="qa-chip"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {error ? (
          <button
            type="button"
            className="qa-banner-error"
            onClick={() => void load()}
            style={{ width: '100%', textAlign: 'left', marginBottom: 14 }}
          >
            {error} · Chạm để thử lại
          </button>
        ) : null}

        {rows === null ? (
          <p className="qa-muted">Đang tải...</p>
        ) : list.length === 0 ? (
          <p className="qa-muted">Chưa có giao dịch.</p>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {list.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() =>
                  row.type === 'PACKAGE'
                    ? navigate(`/package-payment?paymentId=${row.referenceId}`)
                    : navigate('/orders')
                }
                style={{
                  width: '100%',
                  textAlign: 'left',
                  padding: 16,
                  borderRadius: 14,
                  backgroundColor: '#1b2022',
                  border: '1px solid #293134',
                  display: 'grid',
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'baseline',
                    gap: 10,
                  }}
                >
                  <strong style={{ color: '#e9f0e5', fontSize: 15 }}>{row.title}</strong>
                  <span
                    className="qa-tabular"
                    style={{ color: '#d9ff00', fontSize: 15, fontWeight: 800 }}
                  >
                    {Number(row.amount).toLocaleString('vi-VN')}đ
                  </span>
                </div>
                <span style={{ color: '#929d92', fontSize: 12 }}>
                  {row.type === 'PACKAGE' ? 'Gói tập' : 'Đơn sản phẩm'} ·{' '}
                  {new Date(row.date).toLocaleString('vi-VN')}
                </span>
                <span style={{ color: '#d9ff00', fontSize: 12, fontWeight: 700 }}>
                  {statusText[row.status] || row.status}
                </span>
                {row.paymentMethod ? (
                  <span style={{ color: '#929d92', fontSize: 12 }}>
                    Phương thức: {methodText[row.paymentMethod] || row.paymentMethod}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
