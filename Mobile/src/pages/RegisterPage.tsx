import { useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { AuthButton, AuthField, AuthLink, AuthScreen } from '@/components/AuthUi';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';

const GOALS = [
  { id: 'Hypertrophy', label: 'Tăng cơ bắp', tag: 'Hypertrophy', icon: 'barbell-outline' },
  { id: 'Fat Burn', label: 'Giảm mỡ / Siết', tag: 'Fat Burn', icon: 'flame-outline' },
  { id: 'Endurance', label: 'Rèn thể lực', tag: 'Endurance', icon: 'fitness-outline' },
  { id: 'Mobility', label: 'Yoga & Phục hồi', tag: 'Mobility', icon: 'body-outline' },
] as const;

export default function RegisterPage() {
  usePageTitle('Đăng ký hội viên');
  const navigate = useNavigate();
  const { register } = useAuth();
  const submittingRef = useRef(false);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    email: '',
    password: '',
    confirm: '',
  });
  const [goalsSelected, setGoalsSelected] = useState<string[]>([]);
  const [terms, setTerms] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [message, setMessage] = useState('');

  const normalizedPhone = form.phone.replace(/\s/g, '').replace(/^\+84/, '0');
  const errors = {
    name:
      !form.name.trim() || form.name.trim().length > 100
        ? 'Vui lòng nhập họ và tên (tối đa 100 ký tự).'
        : '',
    phone: !/^0[35789]\d{8}$/.test(normalizedPhone)
      ? 'Số di động Việt Nam không hợp lệ.'
      : '',
    email:
      form.email.trim().length > 100 || !/^\S+@\S+\.\S+$/.test(form.email.trim())
        ? 'Email không hợp lệ.'
        : '',
    password:
      form.password.length < 8 ||
      form.password.length > 255 ||
      !/[A-Za-z]/.test(form.password) ||
      !/\d/.test(form.password)
        ? 'Mật khẩu cần 8–255 ký tự, gồm chữ và số.'
        : '',
    confirm:
      !form.confirm || form.confirm !== form.password
        ? 'Mật khẩu xác nhận không khớp.'
        : '',
    terms: !terms ? 'Vui lòng đồng ý với điều khoản.' : '',
  };

  const strength = !form.password
    ? 0
    : form.password.length < 8
      ? 1
      : /[A-Za-z]/.test(form.password) &&
          /\d/.test(form.password) &&
          /[^A-Za-z0-9]/.test(form.password)
        ? 3
        : 2;

  const strengthLabel = ['CHƯA NHẬP', 'YẾU', 'TRUNG BÌNH', 'MẠNH'][strength];

  function toggleGoal(goalLabel: string) {
    if (submitting || success) return;
    setGoalsSelected((prev) =>
      prev.includes(goalLabel) ? prev.filter((item) => item !== goalLabel) : [...prev, goalLabel]
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (success) {
      navigate('/login', { replace: true });
      return;
    }
    setSubmitted(true);
    setMessage('');

    const hasError = Object.values(errors).some(Boolean);
    if (hasError || submittingRef.current) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const apiError = await register({
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        password: form.password,
        fitnessGoal: goalsSelected.length ? goalsSelected.join(', ') : undefined,
      });
      if (apiError) {
        setMessage(apiError);
      } else {
        setSuccess(true);
        setMessage('Đăng ký thành công! Hãy đăng nhập bằng email và mật khẩu vừa tạo.');
      }
    } catch (caught) {
      setMessage(
        caught instanceof Error
          ? caught.message
          : 'Đăng ký thất bại. Vui lòng thử lại.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <AuthScreen>
      <div
        style={{
          padding: 18,
          borderRadius: 16,
          backgroundColor: '#2b2d2e',
          marginBottom: 22,
        }}
      >
        <div className="qa-kicker" style={{ marginBottom: 8 }}>
          ϟ ĐẶC QUYỀN HỘI VIÊN MỚI
        </div>
        <h1 className="qa-h1" style={{ marginBottom: 8 }}>
          Gia nhập <span style={{ color: C.lime }}>QA-Gym</span>
        </h1>
        <p className="qa-muted" style={{ margin: '0 0 14px', fontSize: 14 }}>
          Tạo tài khoản hội viên để nhận ngay 1 buổi tập 1-1 cùng HLV &amp; phân tích chỉ số InBody 770 miễn phí!
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {[
            { icon: 'fitness-outline', text: '1x HLV Pro' },
            { icon: 'stats-chart-outline', text: 'InBody Scan' },
            { icon: 'ribbon-outline', text: 'Pass 30 ngày' },
          ].map((pill) => (
            <span
              key={pill.text}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 10px',
                borderRadius: 9999,
                backgroundColor: C.background,
                fontSize: 12,
                fontWeight: 700,
                color: C.text,
              }}
            >
              <AppIcon name={pill.icon} size={14} color={C.mint} />
              <span>{pill.text}</span>
            </span>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <AuthField
          label="HỌ VÀ TÊN"
          icon="person-outline"
          autoComplete="name"
          placeholder="Nguyễn Tuấn Anh"
          value={form.name}
          disabled={submitting || success}
          onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
          error={submitted ? errors.name : ''}
          required
        />

        <AuthField
          label="SỐ ĐIỆN THOẠI"
          icon="call-outline"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0912 345 678"
          value={form.phone}
          disabled={submitting || success}
          onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
          error={submitted ? errors.phone : ''}
          required
        />

        <AuthField
          label="EMAIL"
          icon="mail-outline"
          type="email"
          autoComplete="email"
          placeholder="email@example.com"
          value={form.email}
          disabled={submitting || success}
          onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
          error={submitted ? errors.email : ''}
          required
        />

        <AuthField
          label="MẬT KHẨU"
          icon="lock-closed-outline"
          password
          autoComplete="new-password"
          hint="Tối thiểu 8 ký tự, gồm chữ cái và chữ số."
          placeholder="Ít nhất 8 ký tự, gồm chữ và số"
          value={form.password}
          disabled={submitting || success}
          onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
          error={submitted ? errors.password : ''}
          required
        />

        <div style={{ margin: '-6px 0 16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
            <span className="qa-muted" style={{ fontSize: 11, fontWeight: 700 }}>
              ĐỘ MẠNH MẬT KHẨU
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                color: strength === 1 ? C.error : C.lime,
              }}
            >
              {strengthLabel}
            </span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            {[1, 2, 3].map((bar) => (
              <div
                key={bar}
                style={{
                  height: 4,
                  borderRadius: 4,
                  backgroundColor:
                    strength >= bar ? (strength === 1 ? C.error : C.lime) : '#282a2d',
                }}
              />
            ))}
          </div>
        </div>

        <AuthField
          label="XÁC NHẬN MẬT KHẨU"
          icon="lock-closed-outline"
          password
          autoComplete="new-password"
          placeholder="Nhập lại mật khẩu"
          value={form.confirm}
          disabled={submitting || success}
          onChange={(e) => setForm((p) => ({ ...p, confirm: e.target.value }))}
          error={submitted ? errors.confirm : ''}
          required
        />

        <fieldset
          style={{
            border: 0,
            padding: 0,
            margin: '0 0 18px',
          }}
        >
          <legend className="qa-label" style={{ marginBottom: 4 }}>
            MỤC TIÊU TẬP LUYỆN CHÍNH
          </legend>
          <div className="qa-muted" style={{ fontSize: 12, marginBottom: 10 }}>
            Tùy chọn (có thể chọn nhiều)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
            {GOALS.map((goal) => {
              const selected = goalsSelected.includes(goal.label);
              return (
                <button
                  key={goal.id}
                  type="button"
                  disabled={submitting || success}
                  aria-pressed={selected}
                  onClick={() => toggleGoal(goal.label)}
                  style={{
                    minHeight: 56,
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: `1px solid ${selected ? '#394713' : '#2c3133'}`,
                    backgroundColor: selected ? '#232a18' : C.surfaceLow,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    textAlign: 'left',
                  }}
                >
                  <span
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 10,
                      backgroundColor: selected ? C.lime : C.surfaceHigh,
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <AppIcon
                      name={goal.icon}
                      size={18}
                      color={selected ? '#283500' : C.muted}
                    />
                  </span>
                  <span style={{ display: 'grid', gap: 2 }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: C.text }}>
                      {goal.label}
                    </span>
                    <span style={{ fontSize: 11, color: C.muted }}>{goal.tag}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <div style={{ marginBottom: 18 }}>
          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              cursor: 'pointer',
              fontSize: 13,
              lineHeight: 1.5,
              color: C.muted,
            }}
          >
            <input
              type="checkbox"
              checked={terms}
              disabled={submitting || success}
              onChange={(e) => setTerms(e.target.checked)}
              style={{ width: 18, height: 18, marginTop: 2, accentColor: C.lime }}
            />
            <span>
              Tôi đồng ý với Điều khoản dịch vụ &amp; Chính sách bảo mật của QA-Gym.
            </span>
          </label>
          {submitted && errors.terms ? (
            <p className="qa-error-text" role="alert" style={{ marginTop: 6 }}>
              {errors.terms}
            </p>
          ) : null}
        </div>

        {message ? (
          <p
            className={success ? 'qa-banner-success' : 'qa-banner-error'}
            role={success ? 'status' : 'alert'}
            style={{ margin: '0 0 16px' }}
          >
            {message}
          </p>
        ) : null}

        <AuthButton
          type="submit"
          title={
            success
              ? 'ĐĂNG NHẬP NGAY'
              : submitting
                ? 'ĐANG ĐĂNG KÝ...'
                : 'ĐĂNG KÝ HỘI VIÊN'
          }
          disabled={submitting}
        />
      </form>

      <div
        style={{
          marginTop: 22,
          padding: 16,
          borderRadius: 14,
          backgroundColor: '#0c0e11',
          border: '1px solid #2c3133',
          display: 'flex',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <AppIcon name="trophy-outline" size={26} color={C.lime} />
        <div>
          <div style={{ fontWeight: 700, fontSize: 14, color: C.text }}>
            Hơn 12,400+ gymer đã tham gia
          </div>
          <div className="qa-muted" style={{ fontSize: 12 }}>
            Cộng đồng tập luyện bứt phá giới hạn số 1
          </div>
        </div>
      </div>

      <AuthLink text="Đã có tài khoản?" action="Đăng nhập" href="/login" />
    </AuthScreen>
  );
}
