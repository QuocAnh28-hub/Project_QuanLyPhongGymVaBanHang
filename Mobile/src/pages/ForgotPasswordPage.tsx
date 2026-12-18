import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { AuthButton, AuthField, AuthScreen } from '@/components/AuthUi';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';

export default function ForgotPasswordPage() {
  usePageTitle('Khôi phục mật khẩu');
  const navigate = useNavigate();
  const { beginRecovery } = useAuth();
  const lock = useRef(false);

  const [method, setMethod] = useState<'sms' | 'email'>('email');
  const [credential, setCredential] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    if (!credential.trim()) {
      setError('Vui lòng nhập số điện thoại hoặc email.');
      return;
    }
    if (method === 'email' && !/^\S+@\S+\.\S+$/.test(credential.trim())) {
      setError('Email không hợp lệ.');
      return;
    }
    if (method === 'sms' && !/^\d{9,11}$/.test(credential.replace(/\s/g, ''))) {
      setError('Số điện thoại không hợp lệ.');
      return;
    }

    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await beginRecovery(credential);
      navigate('/verify-otp');
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Không thể gửi mã xác nhận.'
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <AuthScreen>
      <div style={{ display: 'grid', justifyItems: 'center', marginBottom: 18 }}>
        <div
          style={{
            position: 'relative',
            width: 98,
            height: 98,
            borderRadius: 49,
            backgroundColor: C.surfaceHigh,
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <div
            style={{
              width: 68,
              height: 68,
              borderRadius: 34,
              backgroundColor: '#0c0e11',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <AppIcon name="lock-closed" size={28} color={C.lime} />
          </div>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              right: 4,
              bottom: 4,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: '#00a572',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <AppIcon name="flash" size={14} color="#00311f" />
          </span>
        </div>
      </div>

      <h1 className="qa-h1" style={{ textAlign: 'center', marginBottom: 10 }}>
        Khôi phục mật khẩu
      </h1>
      <p
        className="qa-muted"
        style={{ textAlign: 'center', margin: '0 0 20px', fontSize: 15 }}
      >
        Đừng lo lắng! Hãy nhập email đã đăng ký tài khoản QA-Gym, chúng tôi sẽ gửi mã OTP xác thực tức thì.
      </p>

      <div style={{ display: 'grid', gap: 10, marginBottom: 18 }} role="radiogroup" aria-label="Phương thức nhận mã OTP">
        {[
          {
            key: 'sms' as const,
            icon: 'chatbox-ellipses-outline',
            title: 'Gửi mã OTP qua SMS',
            subtitle: 'Chưa hỗ trợ',
            disabled: true,
          },
          {
            key: 'email' as const,
            icon: 'mail-open-outline',
            title: 'Gửi mã OTP qua Email',
            subtitle: 'Sử dụng email đã đăng ký tài khoản',
            badge: 'KHUYÊN DÙNG',
            disabled: false,
          },
        ].map((item) => {
          const selected = method === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={busy || item.disabled}
              onClick={() => setMethod(item.key)}
              className="qa-btn-choice"
              data-selected={selected ? 'true' : undefined}
              style={{ justifyContent: 'space-between', padding: '12px 14px' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <AppIcon
                  name={item.icon}
                  size={20}
                  color={selected ? C.lime : C.muted}
                />
                <span style={{ display: 'grid', gap: 2 }}>
                  <strong style={{ fontSize: 14 }}>{item.title}</strong>
                  <span style={{ fontSize: 12, color: C.muted }}>{item.subtitle}</span>
                </span>
              </span>
              {item.badge ? (
                <span
                  style={{
                    fontSize: 10,
                    fontWeight: 800,
                    padding: '4px 8px',
                    borderRadius: 9999,
                    backgroundColor: '#343d1b',
                    color: C.lime,
                  }}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <AuthField
          label="EMAIL ĐÃ ĐĂNG KÝ"
          icon={method === 'sms' ? 'phone-portrait-outline' : 'mail-outline'}
          type={method === 'sms' ? 'tel' : 'email'}
          autoComplete="email"
          placeholder={method === 'sms' ? '09xx xxx 678' : 'email@example.com'}
          disabled={busy}
          value={credential}
          onChange={(e) => setCredential(e.target.value)}
          error={error}
          right={
            credential ? (
              <button
                type="button"
                aria-label="Xóa nội dung"
                onClick={() => setCredential('')}
                style={{
                  background: 'transparent',
                  border: 0,
                  padding: 4,
                  color: C.muted,
                }}
              >
                <AppIcon name="close-circle-outline" size={20} />
              </button>
            ) : null
          }
          required
        />

        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
            padding: 14,
            borderRadius: 12,
            backgroundColor: C.surfaceHigh,
            marginBottom: 18,
            fontSize: 13,
            lineHeight: 1.5,
            color: C.muted,
          }}
        >
          <AppIcon name="shield-checkmark-outline" size={22} color={C.lime} />
          <span>
            Lưu ý: Mã OTP sẽ hết hạn sau 2 phút. Tuyệt đối không cung cấp mã cho bất kỳ ai kể cả HLV hay nhân viên phòng gym.
          </span>
        </div>

        <AuthButton
          type="submit"
          title={busy ? 'ĐANG GỬI MÃ...' : 'GỬI MÃ XÁC THỰC'}
          disabled={busy}
        />
      </form>

      <a
        href="tel:19008899"
        style={{
          marginTop: 18,
          padding: '12px 14px',
          borderRadius: 12,
          backgroundColor: C.surface,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          fontSize: 13,
          fontWeight: 600,
          color: C.text,
        }}
      >
        <AppIcon name="headset-outline" size={18} color={C.mint} />
        <span>Sự cố nhận mã? Gọi Lễ tân: 1900 8899</span>
      </a>

      <button
        type="button"
        onClick={() => navigate('/login', { replace: true })}
        style={{
          marginTop: 18,
          width: '100%',
          minHeight: 44,
          background: 'transparent',
          border: 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          color: C.muted,
          fontSize: 13,
          fontWeight: 700,
        }}
      >
        <AppIcon name="chevron-back" size={16} color={C.muted} />
        <span>QUAY LẠI ĐĂNG NHẬP</span>
      </button>
    </AuthScreen>
  );
}
