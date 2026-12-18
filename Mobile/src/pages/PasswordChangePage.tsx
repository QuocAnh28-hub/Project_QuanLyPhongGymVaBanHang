import { useId, useState, type FormEvent } from 'react';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { changePassword } from '@/lib/password-api';

export default function PasswordChangePage() {
  usePageTitle('Đổi mật khẩu');
  const { user } = useAuth();
  const { alert } = useUiFeedback();
  const currentId = useId();
  const nextId = useId();
  const confirmId = useId();

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);

  const strong =
    next.length >= 8 &&
    /[A-Z]/.test(next) &&
    /[a-z]/.test(next) &&
    /\d/.test(next) &&
    /[^A-Za-z0-9]/.test(next);

  const valid =
    !!user?.accountId && !!current && strong && next !== current && confirm === next;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid || !user?.accountId || loading) return;
    setLoading(true);
    try {
      await changePassword(user.accountId, current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      await alert('Thành công', 'Mật khẩu đã được thay đổi.');
    } catch (caught) {
      await alert(
        'Không thể đổi mật khẩu',
        caught instanceof Error ? caught.message : 'Vui lòng thử lại'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#101210' }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader title="ĐỔI MẬT KHẨU" fallbackTo="/profile" />

        <p style={{ color: '#aeb9aa', fontSize: 13, lineHeight: 1.6, margin: '4px 0 18px' }}>
          Mật khẩu mới cần ít nhất 8 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
          <div style={{ display: 'grid', gap: 6 }}>
            <label htmlFor={currentId} style={{ color: '#d9ff00', fontSize: 13, fontWeight: 700 }}>
              Mật khẩu hiện tại
            </label>
            <input
              id={currentId}
              type="password"
              autoComplete="current-password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
              className="qa-input-standalone"
              style={{ backgroundColor: '#232826' }}
              required
            />
          </div>

          <div style={{ display: 'grid', gap: 6 }}>
            <label htmlFor={nextId} style={{ color: '#d9ff00', fontSize: 13, fontWeight: 700 }}>
              Mật khẩu mới
            </label>
            <input
              id={nextId}
              type="password"
              autoComplete="new-password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              className="qa-input-standalone"
              style={{ backgroundColor: '#232826' }}
              aria-invalid={Boolean(next && !strong)}
              required
            />
            {next && !strong ? (
              <p className="qa-error-text" style={{ color: '#ff9f9f' }}>
                Mật khẩu mới chưa đủ mạnh.
              </p>
            ) : null}
          </div>

          <div style={{ display: 'grid', gap: 6 }}>
            <label htmlFor={confirmId} style={{ color: '#d9ff00', fontSize: 13, fontWeight: 700 }}>
              Nhập lại mật khẩu mới
            </label>
            <input
              id={confirmId}
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="qa-input-standalone"
              style={{ backgroundColor: '#232826' }}
              aria-invalid={Boolean(confirm && confirm !== next)}
              required
            />
            {confirm && confirm !== next ? (
              <p className="qa-error-text" style={{ color: '#ff9f9f' }}>
                Mật khẩu nhập lại không khớp.
              </p>
            ) : null}
          </div>

          <button
            type="submit"
            className="qa-btn-primary"
            disabled={!valid || loading}
            style={{ backgroundColor: '#d9ff00', color: '#182000' }}
          >
            {loading ? 'ĐANG LƯU...' : 'ĐỔI MẬT KHẨU'}
          </button>
        </form>

        <p style={{ color: '#8f9b92', fontSize: 12, marginTop: 20, textAlign: 'center' }}>
          Xác thực hai yếu tố và sinh trắc học: Chưa hỗ trợ.
        </p>
      </main>
    </div>
  );
}
