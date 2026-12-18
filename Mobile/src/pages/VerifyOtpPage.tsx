import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthButton, AuthField, AuthScreen } from '@/components/AuthUi';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';

export default function VerifyOtpPage() {
  usePageTitle('Xác thực mã OTP');
  const navigate = useNavigate();
  const { recovery, verifyOtp, beginRecovery } = useAuth();
  const lock = useRef(false);

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const remaining = Math.max(
    0,
    Math.ceil(((recovery?.resendAt || 0) - now) / 1000)
  );

  async function runAction(resend: boolean) {
    if (lock.current || !recovery) return;
    if (!resend && !/^\d{6}$/.test(code)) {
      setError('Vui lòng nhập đủ 6 chữ số.');
      return;
    }
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (resend) {
        await beginRecovery(recovery.email);
      } else {
        const verified = await verifyOtp(code);
        if (verified) navigate('/reset-password', { replace: true });
        else setError('Phiên xác thực không hợp lệ. Hãy yêu cầu mã mới.');
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không thể xác thực.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void runAction(false);
  }

  return (
    <AuthScreen>
      <h1 className="qa-h1" style={{ marginBottom: 10 }}>
        Xác thực mã
      </h1>
      <p className="qa-muted" style={{ margin: '0 0 22px', fontSize: 15 }}>
        {recovery
          ? `Nếu ${recovery.email} thuộc tài khoản đang hoạt động, mã đã được gửi đến email này. Kiểm tra cả thư rác. Mã có hiệu lực trong 2 phút.`
          : 'Hãy bắt đầu lại từ màn Quên mật khẩu.'}
      </p>

      <form onSubmit={handleSubmit} noValidate>
        <AuthField
          label="MÃ XÁC THỰC"
          icon="key-outline"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="6 chữ số"
          disabled={busy}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
          error={error}
          required
        />

        <div style={{ display: 'grid', gap: 10 }}>
          <AuthButton
            type="submit"
            title={busy ? 'ĐANG XỬ LÝ...' : 'XÁC THỰC'}
            disabled={!recovery || busy}
          />
          <button
            type="button"
            className="qa-btn-secondary"
            disabled={!recovery || busy || remaining > 0}
            onClick={() => void runAction(true)}
          >
            {remaining ? `GỬI LẠI SAU ${remaining} GIÂY` : 'GỬI LẠI MÃ'}
          </button>
          <button
            type="button"
            className="qa-btn-secondary"
            disabled={busy}
            onClick={() => navigate('/forgot-password', { replace: true })}
            style={{ color: C.muted }}
          >
            ĐỔI EMAIL
          </button>
        </div>
      </form>
    </AuthScreen>
  );
}
