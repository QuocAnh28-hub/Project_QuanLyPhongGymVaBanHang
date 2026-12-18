import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import avatarFallbackPng from '@/assets/images/avatar-fallback.png';
import AppHeader from '@/components/AppHeader';
import { AppIcon } from '@/components/AppIcon';
import BackendImage from '@/components/BackendImage';
import { usePageTitle } from '@/hooks/use-page-title';
import { getActivePTs, type ApiPT } from '@/lib/pt-api';

export default function PtPage() {
  usePageTitle('Huấn luyện viên');
  const navigate = useNavigate();

  const [trainers, setTrainers] = useState<ApiPT[] | undefined>(undefined);
  const [filter, setFilter] = useState('Tất cả');
  const [error, setError] = useState('');

  const loadPTs = useCallback(async () => {
    setError('');
    try {
      setTrainers(await getActivePTs());
    } catch (caught) {
      setTrainers([]);
      setError(
        caught instanceof Error ? caught.message : 'Không tải được danh sách PT.'
      );
    }
  }, []);

  useEffect(() => {
    void loadPTs();
  }, [loadPTs]);

  const list = trainers ?? [];
  const specialties = [
    'Tất cả',
    ...new Set(list.map((t) => t.ChuyenMon?.trim()).filter(Boolean) as string[]),
  ];
  const visible =
    filter === 'Tất cả'
      ? list
      : list.filter((t) => t.ChuyenMon?.trim() === filter);

  return (
    <div>
      <AppHeader />

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div className="qa-kicker" style={{ marginBottom: 4 }}>
            HUẤN LUYỆN VIÊN QA-GYM
          </div>
          <h1 className="qa-h1" style={{ fontSize: 24 }}>
            CHỌN PT PHÙ HỢP
          </h1>
        </div>
        <button
          type="button"
          onClick={() => navigate('/pt-schedule')}
          style={{
            minHeight: 38,
            padding: '6px 14px',
            borderRadius: 9999,
            border: 0,
            backgroundColor: '#caff00',
            color: '#182000',
            fontSize: 12,
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <AppIcon name="calendar" size={14} color="#182000" />
          <span>LỊCH CỦA TÔI</span>
        </button>
      </div>

      {specialties.length > 1 ? (
        <div className="qa-hscroll" style={{ marginBottom: 16 }}>
          {specialties.map((item) => (
            <button
              key={item}
              type="button"
              className="qa-chip"
              aria-pressed={filter === item}
              onClick={() => setFilter(item)}
            >
              {item}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <button
          type="button"
          className="qa-banner-error"
          onClick={() => {
            setTrainers(undefined);
            void loadPTs();
          }}
          style={{ width: '100%', textAlign: 'left', marginBottom: 14 }}
        >
          {error} (Chạm để thử lại)
        </button>
      ) : null}

      {trainers === undefined ? (
        <p className="qa-muted">Đang tải danh sách huấn luyện viên...</p>
      ) : !visible.length && !error ? (
        <p className="qa-muted">Database chưa có PT ACTIVE phù hợp.</p>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {visible.map((trainer) => (
            <button
              key={trainer.PTID}
              type="button"
              onClick={() => navigate(`/pt-detail?trainerId=${trainer.PTID}`)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: 14,
                borderRadius: 16,
                backgroundColor: '#1b2022',
                border: '1px solid #293134',
                textAlign: 'left',
              }}
            >
              <BackendImage
                value={trainer.AnhDaiDien}
                fallback={avatarFallbackPng}
                alt={trainer.HoTen}
                style={{
                  width: 82,
                  height: 96,
                  borderRadius: 12,
                  objectFit: 'cover',
                  flexShrink: 0,
                  backgroundColor: '#101210',
                }}
              />
              <span style={{ flex: 1, display: 'grid', gap: 4 }}>
                <strong style={{ color: '#f0f4ec', fontSize: 16 }}>
                  {trainer.HoTen}
                </strong>
                <span style={{ color: '#d9ff00', fontSize: 12, fontWeight: 700 }}>
                  {trainer.ChuyenMon || 'Chưa cập nhật chuyên môn'}
                </span>
                <span
                  className="qa-muted"
                  style={{
                    fontSize: 12,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {trainer.KinhNghiem || 'Chưa cập nhật kinh nghiệm'}
                </span>
                <span
                  className="qa-tabular"
                  style={{ color: '#49d79e', fontSize: 13, fontWeight: 800, marginTop: 2 }}
                >
                  {Number(trainer.GiaThue).toLocaleString('vi-VN')}đ / buổi
                </span>
              </span>
              <AppIcon name="chevron-right" size={16} color="#d9ff00" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
