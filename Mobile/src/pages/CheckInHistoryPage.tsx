import { useCallback, useEffect, useState } from 'react';
import { SubPageHeader } from '@/components/SubPageHeader';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { getCheckInHistory, type ApiCheckInRecord } from '@/lib/check-in-api';
import {
  recordDurationMinutes,
  sessionsInMonth,
  summarizeCheckInHistory,
} from '@/lib/check-in-summary';

type MonthScope = 'current' | 'previous' | 'all';

function formatDuration(totalMinutes: number) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${m}p` : `${m}p`;
}

function localKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export default function CheckInHistoryPage() {
  usePageTitle('Lịch sử check-in');
  const { user } = useAuth();
  const accountId = user?.accountId;

  const [rows, setRows] = useState<ApiCheckInRecord[]>([]);
  const [scope, setScope] = useState<MonthScope>('current');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now] = useState(() => new Date());

  const load = useCallback(async () => {
    if (!accountId) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setRows(await getCheckInHistory(accountId));
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Không tải được lịch sử check-in.'
      );
    } finally {
      setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void load();
  }, [load]);

  const targetMonth =
    scope === 'all'
      ? null
      : scope === 'previous'
        ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
        : new Date(now.getFullYear(), now.getMonth(), 1);

  const filtered = sessionsInMonth(rows, targetMonth);
  const summary = summarizeCheckInHistory(filtered);
  const overallSummary = summarizeCheckInHistory(rows);

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - i));
    const key = localKey(d);
    return {
      key,
      label: d.toLocaleDateString('vi-VN', { weekday: 'short' }),
      day: d.getDate(),
      attended: overallSummary.attendanceByDay.includes(key),
    };
  });

  const headingTitle =
    targetMonth === null
      ? 'TỔNG QUAN TẤT CẢ'
      : `TỔNG QUAN THÁNG ${String(targetMonth.getMonth() + 1).padStart(2, '0')}/${targetMonth.getFullYear()}`;

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: C.background }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader
          title="SCHEDULE HISTORY"
          fallbackTo="/check-in-pass"
          backLabel="Quay lại QR"
        />

        <section style={{ marginBottom: 16 }}>
          <div className="qa-kicker" style={{ marginBottom: 4 }}>
            NHẬT KÝ TẬP LUYỆN
          </div>
          <h1 className="qa-h1" style={{ fontSize: 24 }}>
            LỊCH SỬ CHECK-IN
          </h1>
        </section>

        <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
          {(
            [
              ['current', 'Tháng hiện tại'],
              ['previous', 'Tháng trước'],
              ['all', 'Tất cả'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="qa-chip"
              aria-pressed={scope === key}
              onClick={() => setScope(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <section className="qa-card" style={{ display: 'grid', gap: 14, marginBottom: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span className="qa-kicker">{headingTitle}</span>
            <span style={{ color: C.lime, fontSize: 12, fontWeight: 800 }}>
              🔥 CHUỖI {overallSummary.streak} NGÀY
            </span>
          </div>

          <div
            className="qa-tabular"
            style={{ fontSize: 28, fontWeight: 800, color: C.text }}
          >
            {summary.totalSessions} BUỔI TẬP
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
            }}
          >
            <div style={{ padding: 10, borderRadius: 10, backgroundColor: C.surfaceLow }}>
              <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                THỜI GIAN
              </div>
              <strong className="qa-tabular" style={{ color: C.mint, fontSize: 14 }}>
                {formatDuration(summary.totalDurationMinutes)}
              </strong>
            </div>
            <div style={{ padding: 10, borderRadius: 10, backgroundColor: C.surfaceLow }}>
              <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                TRONG PHÒNG
              </div>
              <strong className="qa-tabular" style={{ color: C.lime, fontSize: 14 }}>
                {summary.activeSessions}
              </strong>
            </div>
            <div style={{ padding: 10, borderRadius: 10, backgroundColor: C.surfaceLow }}>
              <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                ĐỊA ĐIỂM
              </div>
              <strong style={{ color: C.text, fontSize: 14 }}>QA-Gym</strong>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
              gap: 6,
            }}
          >
            {last7Days.map((day) => (
              <div
                key={day.key}
                style={{
                  padding: '8px 4px',
                  borderRadius: 10,
                  textAlign: 'center',
                  backgroundColor: day.attended ? '#232a18' : C.surfaceLow,
                  border: `1px solid ${day.attended ? C.lime : '#2c3133'}`,
                }}
              >
                <div style={{ fontSize: 10, color: C.muted }}>{day.label}</div>
                <div
                  className="qa-tabular"
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: day.attended ? C.lime : C.text,
                  }}
                >
                  {day.day}
                </div>
              </div>
            ))}
          </div>
        </section>

        {error ? (
          <button
            type="button"
            className="qa-banner-error"
            onClick={() => void load()}
            style={{ width: '100%', textAlign: 'left', marginBottom: 14 }}
          >
            {error} (Chạm để thử lại)
          </button>
        ) : null}

        <div className="qa-kicker" style={{ marginBottom: 10 }}>
          {filtered.length > 0 ? `${filtered.length} LƯỢT CHECK-IN` : 'NHẬT KÝ VÀO CỔNG'}
        </div>

        {loading ? (
          <p className="qa-muted">Đang tải lịch sử...</p>
        ) : filtered.length === 0 ? (
          <div className="qa-card-low" style={{ display: 'grid', gap: 6 }}>
            <strong style={{ color: C.text }}>Chưa có lịch sử check-in</strong>
            <span className="qa-muted">
              Dữ liệu sẽ xuất hiện sau khi cổng hoặc nhân viên quét QR thành công.
            </span>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {filtered.map((record) => {
              const duration = recordDurationMinutes(record);
              const badge =
                record.TrangThai === 'CHECKED_IN'
                  ? 'ĐANG TẬP'
                  : record.ThoiGianCheckOut
                    ? 'HOÀN THÀNH'
                    : 'CHƯA CÓ GIỜ RA';
              return (
                <article key={record.CheckInID} className="qa-card" style={{ display: 'grid', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ color: C.text }}>QA-Gym</strong>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 800,
                        padding: '3px 10px',
                        borderRadius: 9999,
                        backgroundColor:
                          badge === 'HOÀN THÀNH' ? '#1c2b24' : '#2b2d1b',
                        color: badge === 'HOÀN THÀNH' ? C.mint : C.lime,
                      }}
                    >
                      {badge}
                    </span>
                  </div>
                  <div className="qa-muted" style={{ fontSize: 13 }}>
                    GIỜ VÀO: {new Date(record.ThoiGianCheckIn).toLocaleString('vi-VN')}
                  </div>
                  {record.ThoiGianCheckOut ? (
                    <div className="qa-muted" style={{ fontSize: 13 }}>
                      GIỜ RA: {new Date(record.ThoiGianCheckOut).toLocaleString('vi-VN')}
                    </div>
                  ) : null}
                  <div style={{ color: C.lime, fontSize: 12, fontWeight: 700 }}>
                    THỜI LƯỢNG: {duration > 0 ? `${duration} phút` : 'Đang ghi nhận'}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
