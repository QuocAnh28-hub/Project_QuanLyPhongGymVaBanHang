import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import avatarFallbackPng from '@/assets/images/avatar-fallback.png';
import BackendImage from '@/components/BackendImage';
import { ShopRow } from '@/components/ShopCheckoutUi';
import { SubPageHeader } from '@/components/SubPageHeader';
import { usePageTitle } from '@/hooks/use-page-title';
import { getPTDetail, type ApiPT } from '@/lib/pt-api';

export default function PtDetailPage() {
  usePageTitle('Chi tiết huấn luyện viên');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const ptId = Number(params.get('trainerId'));
  const validId = Number.isInteger(ptId) && ptId > 0;

  const [trainer, setTrainer] = useState<ApiPT | null>(null);
  const [loading, setLoading] = useState(validId);
  const [error, setError] = useState(validId ? '' : 'PTID không hợp lệ.');

  useEffect(() => {
    if (!validId) return;
    let active = true;
    setLoading(true);
    setError('');
    getPTDetail(ptId)
      .then((data) => {
        if (active) setTrainer(data);
      })
      .catch((caught) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : 'Không tải được PT.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [ptId, validId]);

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0d1011' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader title="CHI TIẾT HUẤN LUYỆN VIÊN" fallbackTo="/pt" />

        {loading ? (
          <p className="qa-muted">Đang tải thông tin huấn luyện viên...</p>
        ) : error || !trainer ? (
          <div className="qa-card">
            <p className="qa-error-text">{error || 'Không tìm thấy PT.'}</p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 16 }}>
            <section
              className="qa-card"
              style={{ display: 'grid', justifyItems: 'center', textAlign: 'center', gap: 10 }}
            >
              <BackendImage
                value={trainer.AnhDaiDien}
                fallback={avatarFallbackPng}
                alt={trainer.HoTen}
                fetchPriority="high"
                style={{
                  width: 120,
                  height: 140,
                  borderRadius: 16,
                  objectFit: 'cover',
                  border: '2px solid #d9ff00',
                }}
              />
              <h2 className="qa-h1" style={{ fontSize: 24 }}>
                {trainer.HoTen}
              </h2>
              <span style={{ color: '#d9ff00', fontSize: 13, fontWeight: 800 }}>
                {trainer.ChuyenMon || 'Chưa cập nhật chuyên môn'}
              </span>
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 12 }}>
              <ShopRow
                label="KINH NGHIỆM"
                value={trainer.KinhNghiem || 'Chưa cập nhật'}
              />
              <ShopRow
                label="GIÁ THUÊ"
                value={`${Number(trainer.GiaThue).toLocaleString('vi-VN')}đ / buổi`}
              />
              <ShopRow label="EMAIL" value={trainer.Email || 'Chưa cập nhật'} />
              <ShopRow
                label="SỐ ĐIỆN THOẠI"
                value={trainer.SoDienThoai || 'Chưa cập nhật'}
              />
            </section>

            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => navigate(`/pt-booking?trainerId=${trainer.PTID}`)}
            >
              ĐẶT LỊCH THUÊ PT
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
