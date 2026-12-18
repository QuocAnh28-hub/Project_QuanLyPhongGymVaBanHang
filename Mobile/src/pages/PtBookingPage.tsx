import { useCallback, useEffect, useId, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  bookPT,
  getAvailablePTSchedules,
  getPTDetail,
  PTApiError,
  type ApiPT,
  type ApiPTSchedule,
} from '@/lib/pt-api';

export default function PtBookingPage() {
  usePageTitle('Đăng ký lịch PT');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const { alert } = useUiFeedback();
  const noteId = useId();

  const ptId = Number(params.get('trainerId'));
  const validId = Number.isInteger(ptId) && ptId > 0;

  const [trainer, setTrainer] = useState<ApiPT | null>(null);
  const [slots, setSlots] = useState<ApiPTSchedule[]>([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(validId);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(validId ? '' : 'PTID không hợp lệ.');

  const load = useCallback(async () => {
    if (!validId) return;
    setLoading(true);
    setError('');
    try {
      const [detail, availableSlots] = await Promise.all([
        getPTDetail(ptId),
        getAvailablePTSchedules(ptId),
      ]);
      setTrainer(detail);
      setSlots(availableSlots);
      const uniqueDates = [...new Set(availableSlots.map((s) => s.NgayLam))];
      setSelectedDate((prev) =>
        prev && uniqueDates.includes(prev) ? prev : uniqueDates[0] || ''
      );
      setSelected(null);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Không tải được lịch PT.'
      );
    } finally {
      setLoading(false);
    }
  }, [ptId, validId]);

  useEffect(() => {
    void load();
  }, [load]);

  const dates = [...new Set(slots.map((s) => s.NgayLam))];
  const daySlots = slots.filter((s) => s.NgayLam === selectedDate);

  async function submitBooking() {
    if (!selected || !user?.accountId || submitting) return;
    setSubmitting(true);
    try {
      await bookPT({
        accountId: user.accountId,
        scheduleId: selected,
        note,
      });
      await alert('Thành công', 'Đăng ký lịch PT thành công', 'Xem lịch');
      navigate('/pt-schedule', { replace: true });
    } catch (caught) {
      if (caught instanceof PTApiError && caught.code === 'SLOT_NOT_AVAILABLE') {
        await alert(
          'Lịch vừa được đặt',
          'Lịch này vừa được người khác đặt. Vui lòng chọn khung giờ khác.'
        );
        await load();
      } else if (caught instanceof PTApiError && caught.code === 'BOOKING_EXISTS') {
        await alert('Không thể đăng ký', 'Bạn đã đăng ký khung giờ này.');
      } else {
        await alert(
          'Không thể đăng ký',
          caught instanceof Error ? caught.message : 'Vui lòng thử lại.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0d1011' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader title="ĐĂNG KÝ LỊCH PT" fallbackTo="/pt" />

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

        {loading ? (
          <p className="qa-muted">Đang tải lịch trống...</p>
        ) : trainer ? (
          <div className="qa-stack" style={{ gap: 16 }}>
            <section className="qa-card" style={{ display: 'grid', gap: 4 }}>
              <span className="qa-kicker">HUẤN LUYỆN VIÊN</span>
              <h2 className="qa-h2">{trainer.HoTen}</h2>
              <span style={{ color: '#49d79e', fontWeight: 700, fontSize: 13 }}>
                {Number(trainer.GiaThue).toLocaleString('vi-VN')}đ / buổi
              </span>
            </section>

            <section className="qa-card qa-stack" style={{ gap: 10 }}>
              <span className="qa-kicker">CHỌN NGÀY</span>
              {dates.length === 0 ? (
                <p className="qa-muted" style={{ margin: 0 }}>
                  Hiện chưa có lịch AVAILABLE.
                </p>
              ) : (
                <div className="qa-hscroll">
                  {dates.map((date) => (
                    <button
                      key={date}
                      type="button"
                      className="qa-chip"
                      aria-pressed={selectedDate === date}
                      onClick={() => {
                        setSelectedDate(date);
                        setSelected(null);
                      }}
                    >
                      {date}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 10 }}>
              <span className="qa-kicker">CHỌN KHUNG GIỜ</span>
              {daySlots.length === 0 ? (
                <p className="qa-muted" style={{ margin: 0 }}>
                  Không có lịch AVAILABLE trong ngày này.
                </p>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: 8,
                  }}
                >
                  {daySlots.map((slot) => (
                    <button
                      key={slot.LichPTID}
                      type="button"
                      className="qa-btn-choice qa-tabular"
                      data-selected={selected === slot.LichPTID ? 'true' : undefined}
                      onClick={() => setSelected(slot.LichPTID)}
                    >
                      {slot.GioBatDau.slice(0, 5)} - {slot.GioKetThuc.slice(0, 5)}
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section className="qa-card" style={{ display: 'grid', gap: 8 }}>
              <label htmlFor={noteId} className="qa-kicker">
                GHI CHÚ CHO PT
              </label>
              <textarea
                id={noteId}
                rows={3}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: Muốn tập trung tăng cơ"
                className="qa-input-standalone"
              />
            </section>

            <button
              type="button"
              className="qa-btn-primary"
              disabled={!selected || loading || submitting || !user?.accountId}
              onClick={() => void submitBooking()}
            >
              {submitting ? 'ĐANG ĐĂNG KÝ...' : 'ĐĂNG KÝ LỊCH PT'}
            </button>
          </div>
        ) : null}
      </main>
    </div>
  );
}
