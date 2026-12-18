import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthButton, AuthField, AuthScreen } from '@/components/AuthUi';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';

export default function ResetPasswordPage() {
  usePageTitle('Đặt lại mật khẩu');
  const navigate = useNavigate();
  const { recovery, resetPassword } = useAuth();
  const lock = useRef(false);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || !recovery?.verified) return;
    if (
      password.length < 8 ||
      password.length > 255 ||
      !/[A-Za-z]/.test(password) ||
      !/\d/.test(password)
    ) {
      setError('Mật khẩu cần 8–255 ký tự, gồm chữ và số.');
      return;
    }
    if (password !== confirm) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const ok = await resetPassword(password);
      if (ok) navigate('/login', { replace: true });
      else setError('Phiên khôi phục không hợp lệ.');
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Không thể lưu mật khẩu. Vui lòng thử lại.'
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthScreen>
      <h1 className="qa-h1" style={{ marginBottom: 10 }}>
        Đặt lại mật khẩu
      </h1>
      <p className="qa-muted" style={{ margin: '0 0 22px', fontSize: 15 }}>
        {recovery?.verified
          ? 'Tạo mật khẩu mới cho tài khoản QA-Gym. Phiên xác thực có hiệu lực trong 5 phút.'
          : 'Hãy yêu cầu mã xác nhận trước khi đặt lại mật khẩu.'}
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <AuthField
          label="MẬT KHẨU MỚI"
          icon="lock-closed-outline"
          password
          autoComplete="new-password"
          hint="8–255 ký tự, gồm chữ cái và chữ số."
          placeholder="Ít nhất 8 ký tự"
          disabled={busy}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <AuthField
          label="XÁC NHẬN MẬT KHẨU"
          icon="lock-closed-outline"
          password
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu mới"
          disabled={busy}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={error}
          required
        />

        <div style={{ display: 'grid', gap: 10 }}>
          <AuthButton
            type="submit"
            title={busy ? 'ĐANG LƯU...' : 'LƯU MẬT KHẨU'}
            disabled={!recovery?.verified || busy}
          />
          <button
            type="button"
            className="qa-btn-secondary"
            disabled={busy}
            onClick={() => navigate('/forgot-password', { replace: true })}
          >
            YÊU CẦU MÃ MỚI
          </button>
        </div>
      </form>
    </AuthScreen>
  );
}
