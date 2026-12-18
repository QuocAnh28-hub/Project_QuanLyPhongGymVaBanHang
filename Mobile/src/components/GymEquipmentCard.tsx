import { useEffect, useState } from 'react';
import {
  equipmentImageUrl,
  getGymEquipment,
  type GymEquipment,
} from '@/lib/equipment-api';
import { AppIcon } from './AppIcon';

const categories = ['Tất cả', 'Cardio', 'Sức mạnh', 'Đa năng'] as const;
const groups = {
  CARDIO: { label: 'Cardio', icon: 'walk-outline', color: '#8cebd2' },
  STRENGTH: { label: 'Sức mạnh', icon: 'barbell-outline', color: '#d9ff00' },
  MULTI: { label: 'Đa năng', icon: 'body-outline', color: '#8fb7ff' },
} as const;

export default function GymEquipmentSection() {
  const [category, setCategory] = useState<(typeof categories)[number]>('Tất cả');
  const [equipment, setEquipment] = useState<GymEquipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    setLoading(true);
    setError('');
    getGymEquipment(controller.signal)
      .then((rows) => {
        if (active) setEquipment(rows);
      })
      .catch(() => {
        if (active) {
          setEquipment([]);
          setError('Chưa tải được máy tập. Vui lòng thử lại.');
        }
      })
      .finally(() => {
        clearTimeout(timeout);
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [reload]);

  const equipmentList = equipment.filter(
    (item) => category === 'Tất cả' || groups[item.NhomMay]?.label === category
  );

  return (
    <section
      aria-label="Máy tập tại phòng"
      className="qa-stack"
      style={{ marginBottom: 24 }}
    >
      <h2 style={{ margin: 0, color: '#f2f6ea', fontSize: 16, fontWeight: 800 }}>
        Máy tập tại phòng
      </h2>
      <p style={{ margin: '8px 0 14px', color: '#9ca599', fontSize: 12, lineHeight: 1.5 }}>
        Khám phá thiết bị cho từng nhóm cơ và mục tiêu tập luyện.
      </p>

      <div className="qa-hscroll" style={{ marginBottom: 14 }}>
        {categories.map((item) => {
          const active = item === category;
          const count =
            item === 'Tất cả'
              ? equipment.length
              : equipment.filter((m) => groups[m.NhomMay]?.label === item).length;
          return (
            <button
              key={item}
              type="button"
              className="qa-chip"
              aria-pressed={active}
              onClick={() => setCategory(item)}
            >
              {item} ({count})
            </button>
          );
        })}
      </div>

      {loading ? (
        <p style={{ color: '#aeb59e', fontSize: 13 }}>Đang tải máy tập…</p>
      ) : null}

      {error ? (
        <div style={{ marginBottom: 12, display: 'grid', gap: 6 }}>
          <span style={{ color: '#aeb59e', fontSize: 13 }}>{error}</span>
          <button
            type="button"
            onClick={() => setReload((value) => value + 1)}
            style={{
              justifySelf: 'start',
              background: 'transparent',
              border: 0,
              padding: '6px 0',
              color: '#d9ff00',
              fontSize: 13,
              fontWeight: 700,
            }}
          >
            Thử lại
          </button>
        </div>
      ) : null}

      {!loading && !error && !equipmentList.length ? (
        <p style={{ color: '#aeb59e', fontSize: 13 }}>
          Chưa có máy tập trong nhóm này.
        </p>
      ) : null}

      {!loading && !error && equipmentList.length > 0 ? (
        <div className="qa-hscroll" key={category}>
          {equipmentList.map((item) => {
            const appearance = groups[item.NhomMay] || groups.STRENGTH;
            const image = equipmentImageUrl(item.HinhAnh);
            return (
              <article
                key={item.MayTapID}
                style={{
                  width: 268,
                  flexShrink: 0,
                  padding: 16,
                  borderRadius: 14,
                  backgroundColor: '#1c211d',
                  border: '1px solid #2c322c',
                }}
              >
                {image ? (
                  <img
                    src={image}
                    alt={item.TenMay}
                    loading="lazy"
                    style={{
                      width: '100%',
                      height: 140,
                      objectFit: 'contain',
                      borderRadius: 10,
                      marginBottom: 14,
                      backgroundColor: '#141716',
                    }}
                  />
                ) : null}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 14,
                  }}
                >
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      borderRadius: 14,
                      backgroundColor: `${appearance.color}18`,
                      display: 'grid',
                      placeItems: 'center',
                    }}
                  >
                    <AppIcon
                      name={appearance.icon}
                      size={28}
                      color={appearance.color}
                    />
                  </div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      color: appearance.color,
                    }}
                  >
                    {appearance.label.toLocaleUpperCase('vi-VN')}
                  </span>
                </div>
                <h3
                  style={{
                    margin: 0,
                    color: '#f0f4e8',
                    fontSize: 17,
                    fontWeight: 800,
                  }}
                >
                  {item.TenMay}
                </h3>
                {item.NhomCo ? (
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      marginTop: 6,
                      color: appearance.color,
                    }}
                  >
                    {item.NhomCo}
                  </div>
                ) : null}
                <p
                  style={{
                    color: '#aeb59e',
                    fontSize: 13,
                    lineHeight: 1.5,
                    margin: '10px 0 0',
                  }}
                >
                  {item.MoTa}
                </p>
                <div
                  style={{
                    color: '#8f9b92',
                    fontSize: 11,
                    lineHeight: 1.5,
                    marginTop: 12,
                  }}
                >
                  {item.SoLuong} máy{item.ViTri ? ` · ${item.ViTri}` : ''}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          marginTop: 12,
          color: '#9ca599',
          fontSize: 12,
          lineHeight: 1.5,
        }}
      >
        <AppIcon name="information-circle-outline" size={18} color="#aeb59e" />
        <span>
          Lần đầu sử dụng? Hãy nhờ huấn luyện viên hướng dẫn cách chỉnh máy và tư thế tập.
        </span>
      </div>
    </section>
  );
}
