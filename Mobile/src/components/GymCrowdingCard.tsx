import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { getGymCrowding, type GymCrowding } from '@/lib/check-in-api';
import { AppIcon } from './AppIcon';

const hourLabel = (hour: number) =>
  `${String(hour).padStart(2, '0')}:00 – ${String(hour + 1).padStart(2, '0')}:00`;

const levels = [
  { label: 'Ít người', color: '#85dfad' },
  { label: 'Vừa phải', color: '#e8cd84' },
  { label: 'Đông người', color: '#f28b82' },
  { label: 'Chưa có dữ liệu', color: '#59615b' },
] as const;

export default function GymCrowdingCard() {
  const { user } = useAuth();
  const accountId = user?.accountId;
  const [state, setState] = useState<{
    accountId: number;
    data: GymCrowding;
    updatedAt: number;
  } | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => new Date());
  const [selectedHour, setSelectedHour] = useState(() => new Date().getHours());
  const reloadRef = useRef<() => void>(() => {});

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    if (!accountId) return () => controller.abort();

    let requestVersion = 0;
    const load = async () => {
      setNow(new Date());
      const version = ++requestVersion;
      try {
        const data = await getGymCrowding(controller.signal);
        if (!controller.signal.aborted && version === requestVersion) {
          setState({ accountId, data, updatedAt: Date.now() });
          setError('');
        }
      } catch {
        if (!controller.signal.aborted && version === requestVersion) {
          setState(null);
          setError('Chưa tải được tình hình phòng tập.');
        }
      }
    };

    reloadRef.current = () => {
      void load();
    };
    void load();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 15000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      reloadRef.current = () => {};
      controller.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [accountId]);

  if (!accountId) return null;

  const data = state?.accountId === accountId ? state.data : null;
  const hours = Array.from(
    { length: 24 },
    (_, hour) =>
      data?.hours.find((item) => item.hour === hour) || {
        hour,
        sessions: 0,
        averageCount: 0,
      }
  );
  const peak = Math.max(0, ...hours.map((item) => item.averageCount));
  const axisMax = Math.max(1, Math.ceil(peak));

  // Levels compare historical occupancy with the busiest hour, not room capacity.
  const levelFor = (item: GymCrowding['hours'][number]) =>
    item.sessions === 0
      ? levels[3]
      : levels[
          item.averageCount / (peak || 1) <= 1 / 3
            ? 0
            : item.averageCount / (peak || 1) <= 2 / 3
              ? 1
              : 2
        ];

  const selected = hours[selectedHour];
  const selectedLevel = levelFor(selected);

  return (
    <section
      aria-label="Mức đông phòng tập theo giờ"
      className="qa-stack"
      style={{
        marginBottom: 8,
        padding: 18,
        border: '1px solid #343b36',
        borderRadius: 14,
        backgroundColor: '#1a1c1f',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <AppIcon name="people-outline" size={22} color="#c3f400" />
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#e2e2e6' }}>
          Chọn giờ tập thoải mái
        </h2>
      </div>

      {error ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ color: '#aeb59e', fontSize: 12 }}>{error}</span>
          <button
            type="button"
            onClick={() => reloadRef.current()}
            style={{
              background: 'transparent',
              border: 0,
              color: '#c3f400',
              fontSize: 12,
              fontWeight: 700,
              padding: '6px 8px',
            }}
          >
            Thử lại
          </button>
        </div>
      ) : null}

      {!data && !error ? (
        <p style={{ margin: 0, color: '#aeb59e', fontSize: 12 }}>
          Đang tải tình hình phòng tập…
        </p>
      ) : null}

      {data ? (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingBottom: 14,
              borderBottom: '1px solid #343b36',
            }}
          >
            <span style={{ color: '#aeb59e', fontSize: 12 }}>Đang có mặt</span>
            <span
              className="qa-tabular"
              style={{ color: '#c3f400', fontSize: 25, fontWeight: 700 }}
            >
              {data.currentCount}
              <span style={{ color: '#aeb59e', fontSize: 12, fontWeight: 400 }}>
                {' '}
                người
              </span>
            </span>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <span style={{ color: '#e2e2e6', fontSize: 13, fontWeight: 700 }}>
              Mức đông theo từng giờ
            </span>
            <span style={{ color: '#8f9b92', fontSize: 11 }}>Người trung bình</span>
          </div>

          <div style={{ display: 'flex', gap: 8, minWidth: 0, width: '100%' }}>
            <div
              aria-hidden="true"
              style={{
                width: 32,
                flexShrink: 0,
                height: 140,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              {[axisMax, axisMax / 2, 0].map((value) => (
                <span
                  key={value}
                  style={{ color: '#8f9b92', fontSize: 10, textAlign: 'right' }}
                >
                  {value.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}
                </span>
              ))}
            </div>

            <div className="qa-hscroll" style={{ flex: 1, minWidth: 0, gap: 2, paddingBottom: 8 }}>
              <div style={{ position: 'relative', display: 'flex' }}>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    top: 8,
                    left: 0,
                    right: 0,
                    height: 132,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    pointerEvents: 'none',
                  }}
                >
                  {[0, 1, 2].map((value) => (
                    <div key={value} style={{ height: 1, backgroundColor: '#343b36' }} />
                  ))}
                </div>

                {hours.map((item) => {
                  const level = levelFor(item);
                  const active = item.hour === selectedHour;
                  const barHeight =
                    item.sessions > 0
                      ? Math.max(3, (item.averageCount / axisMax) * 132)
                      : 3;

                  return (
                    <button
                      key={item.hour}
                      type="button"
                      aria-pressed={active}
                      aria-label={`${hourLabel(item.hour)}, ${level.label}${
                        item.sessions > 0
                          ? `, trung bình ${item.averageCount.toLocaleString('vi-VN', {
                              maximumFractionDigits: 1,
                            })} người`
                          : ''
                      }`}
                      onClick={() => setSelectedHour(item.hour)}
                      style={{
                        width: 36,
                        flexShrink: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        borderRadius: 6,
                        padding: '8px 2px 4px',
                        border: 0,
                        backgroundColor: active ? 'rgba(255,255,255,0.08)' : 'transparent',
                      }}
                    >
                      <span
                        style={{
                          height: 132,
                          display: 'flex',
                          alignItems: 'flex-end',
                        }}
                      >
                        <span
                          style={{
                            width: 22,
                            height: barHeight,
                            backgroundColor: level.color,
                            borderTopLeftRadius: 5,
                            borderTopRightRadius: 5,
                            border: active ? '1px solid #eef4e8' : 'none',
                            display: 'block',
                          }}
                        />
                      </span>
                      <span
                        style={{
                          color: item.hour === now.getHours() ? '#c3f400' : '#aeb59e',
                          fontWeight: item.hour === now.getHours() ? 700 : 400,
                          fontSize: 11,
                          marginTop: 8,
                        }}
                      >
                        {String(item.hour).padStart(2, '0')}
                      </span>
                      <span
                        aria-hidden="true"
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: 2,
                          marginTop: 4,
                          backgroundColor:
                            item.hour === now.getHours() ? '#c3f400' : 'transparent',
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <p style={{ margin: 0, color: '#8f9b92', fontSize: 11, lineHeight: 1.5 }}>
            Vuốt ngang để xem đủ 24 giờ · Chạm cột để xem chi tiết
          </p>

          <div
            style={{
              padding: 12,
              borderRadius: 10,
              backgroundColor: '#222724',
              display: 'grid',
              gap: 6,
            }}
          >
            <div style={{ color: '#e2e2e6', fontSize: 13, fontWeight: 600 }}>
              {hourLabel(selectedHour)}
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, color: selectedLevel.color }}>
              {selectedLevel.label}
            </div>
            <div style={{ color: '#aeb59e', fontSize: 12, lineHeight: 1.5 }}>
              {selected.sessions > 0
                ? `Trung bình ${selected.averageCount.toLocaleString('vi-VN', {
                    maximumFractionDigits: 1,
                  })} người có mặt · ${selected.sessions} lượt tập có mặt trong khung giờ này`
                : 'Chưa ghi nhận lượt tập hoàn tất trong khung giờ này.'}
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            {levels.map((level) => (
              <div
                key={level.label}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: level.color,
                  }}
                />
                <span style={{ color: '#8f9b92', fontSize: 11 }}>{level.label}</span>
              </div>
            ))}
          </div>

          <p style={{ margin: 0, color: '#8f9b92', fontSize: 11, lineHeight: 1.5 }}>
            Màu sắc so sánh với giờ đông nhất trong ngày. Chấm xanh đánh dấu giờ hiện tại.
          </p>
          <p style={{ margin: 0, color: '#8f9b92', fontSize: 11, lineHeight: 1.5 }}>
            Dựa trên {data.sampleSessions} lượt đã hoàn tất trong {data.days} ngày trước. Mức độ đông hôm nay có thể khác.
          </p>
        </>
      ) : null}
    </section>
  );
}
