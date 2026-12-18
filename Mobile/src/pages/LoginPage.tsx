import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import gymHeroImage from '@/assets/auth/login/gym-hero.jpg';
import { AppIcon } from '@/components/AppIcon';
import { AuthButton, AuthField, AuthLink, AuthScreen } from '@/components/AuthUi';
import { PwaInstallCard } from '@/components/PwaInstallCard';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';

export default function LoginPage() {
  usePageTitle('Đăng nhập');
  const navigate = useNavigate();
  const { login, savedCredential } = useAuth();
  const [credential, setCredential] = useState(savedCredential);
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(!!savedCredential);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!credential.trim() || !password) {
      setError('Vui lòng nhập tài khoản và mật khẩu.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const ok = await login(credential, password, remember);
      if (ok) {
        navigate('/', { replace: true });
      } else {
        setError('Email, mật khẩu không đúng hoặc tài khoản không được phép đăng nhập.');
      }
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Đăng nhập thất bại. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen showHeader={false}>
      <div style={{ paddingTop: 18 }}>
        <div
          style={{
            position: 'relative',
            height: 152,
            borderRadius: 14,
            overflow: 'hidden',
            marginBottom: 22,
          }}
        >
          <img
            src={gymHeroImage}
            alt="Không gian tập luyện QA-Gym"
            fetchPriority="high"
            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(17,19,22,0.18) 0%, rgba(17,19,22,0.78) 100%)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: 14,
              bottom: 14,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 9999,
              backgroundColor: 'rgba(17, 19, 22, 0.85)',
              border: '1px solid rgba(195, 244, 0, 0.35)',
            }}
          >
            <AppIcon name="flash" size={16} color={C.lime} />
            <span
              className="qa-tabular"
              style={{ color: C.text, fontSize: 11, fontWeight: 700, letterSpacing: 1.1 }}
            >
              HIIT • HYPERTROPHY • ELITE
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
          <div
            aria-hidden="true"
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              backgroundColor: C.surfaceHigh,
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <AppIcon name="barbell" size={20} color={C.lime} />
          </div>
          <span className="qa-kicker">ATHLETIC MATRIX</span>
        </div>

        <h1 className="qa-h1" style={{ marginBottom: 8 }}>
          Chào mừng trở lại
        </h1>
        <p className="qa-muted" style={{ fontSize: 15, margin: '0 0 22px' }}>
          Đăng nhập để tiếp tục hành trình bứt phá giới hạn cùng QA-Gym.
        </p>

        <form onSubmit={handleSubmit} noValidate>
          <AuthField
            label="EMAIL"
            icon="id-card-outline"
            type="email"
            autoComplete="username"
            placeholder="email@gym.vn"
            value={credential}
            onChange={(e) => setCredential(e.target.value)}
            required
          />
          <AuthField
            label="MẬT KHẨU"
            icon="lock-closed-outline"
            password
            autoComplete="current-password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              marginBottom: 18,
              flexWrap: 'wrap',
            }}
          >
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
                minHeight: 36,
                fontSize: 13,
                color: C.muted,
              }}
            >
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                style={{ width: 18, height: 18, accentColor: C.lime }}
              />
              <span>Ghi nhớ đăng nhập</span>
            </label>

            <button
              type="button"
              onClick={() => navigate('/forgot-password')}
              style={{
                background: 'transparent',
                border: 0,
                padding: '6px 4px',
                color: C.lime,
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              Quên mật khẩu?
            </button>
          </div>

          {error ? (
            <p className="qa-banner-error" role="alert" style={{ margin: '0 0 16px' }}>
              {error}
            </p>
          ) : null}

          <AuthButton
            type="submit"
            title={submitting ? 'ĐANG ĐĂNG NHẬP...' : 'ĐĂNG NHẬP NGAY'}
            icon="speedometer-outline"
            disabled={submitting}
          />
        </form>

        <div
          style={{
            marginTop: 22,
            padding: '12px 14px',
            borderRadius: 12,
            backgroundColor: C.surfaceLow,
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              aria-hidden="true"
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: C.mint,
                display: 'inline-block',
              }}
            />
            <span style={{ fontSize: 12, color: C.muted }}>
              QA-Gym Center · Khoái Châu, Hưng Yên
            </span>
          </div>
          <span style={{ fontSize: 11, fontWeight: 800, color: C.mint }}>24/7 OPEN</span>
        </div>

        <AuthLink
          text="Chưa có tài khoản QA-Gym?"
          action="Đăng ký ngay"
          href="/register"
        />

        <div style={{ marginTop: 18 }}>
          <PwaInstallCard />
        </div>
      </div>
    </AuthScreen>
  );
}
