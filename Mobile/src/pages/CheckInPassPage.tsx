import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { QrCodeView } from '@/components/QrCodeView';
import { SubPageHeader } from '@/components/SubPageHeader';
import { homeClubs } from '@/constants/package-detail';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  CheckInApiError,
  createCheckInToken,
  getGymCrowding,
  type CheckInQrToken,
} from '@/lib/check-in-api';

export default function CheckInPassPage() {
  usePageTitle('Mã QR Check-in');
  const navigate = useNavigate();
  const { user } = useAuth();
  const accountId = user?.accountId;

  const mountedRef = useRef(true);
  const requestingRef = useRef(false);

  const [token, setToken] = useState<CheckInQrToken | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [currentCount, setCurrentCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const requestToken = useCallback(async () => {
    if (!accountId) {
      setError('Không tìm thấy tài khoản đăng nhập.');
      setLoading(false);
      return;
    }
    if (requestingRef.current) return;
    requestingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const [nextToken, crowding] = await Promise.all([
        createCheckInToken(accountId),
        getGymCrowding().catch(() => null),
      ]);
      if (!mountedRef.current) return;
      setToken(nextToken);
      const serverExpiryMs = nextToken.expiresAt
        ? Date.parse(nextToken.expiresAt) - Date.now()
        : 0;
      const ttl =
        Math.max(1, Number(nextToken.expiresIn) || Math.ceil(serverExpiryMs / 1000) || 45);
      const now = Date.now();
      setNowMs(now);
      setExpiresAtMs(now + ttl * 1000);
      if (crowding) setCurrentCount(crowding.currentCount);
    } catch (caught) {
      if (!mountedRef.current) return;
      setToken(null);
      setError(
        caught instanceof CheckInApiError
          ? caught.message
          : 'Không thể tải mã QR check-in.'
      );
    } finally {
      requestingRef.current = false;
      if (mountedRef.current) setLoading(false);
    }
  }, [accountId]);

  useEffect(() => {
    void requestToken();
  }, [requestToken]);

  useEffect(() => {
    if (!token) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [token]);

  const secondsLeft = token
    ? Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000))
    : 0;

  useEffect(() => {
    if (token && expiresAtMs > 0 && nowMs >= expiresAtMs) {
      setToken(null);
      void requestToken();
    }
  }, [token, expiresAtMs, nowMs, requestToken]);

  const club = homeClubs[0];

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: C.background }}>
      <main className="qa-subpage-main" style={{ maxWidth: 540 }}>
        <SubPageHeader title="CHECK IN PASS" fallbackTo="/profile" />

        <section style={{ marginBottom: 18 }}>
          <div className="qa-kicker" style={{ marginBottom: 4 }}>
            LỐI VÀO TỰ ĐỘNG
          </div>
          <h1 className="qa-h1" style={{ fontSize: 24 }}>
            CỔNG KIỂM SOÁT QR
          </h1>
        </section>

        <section className="qa-card" style={{ display: 'grid', gap: 10, marginBottom: 16 }}>
          <strong style={{ color: C.text, fontSize: 15 }}>{club.name}</strong>
          <span className="qa-muted" style={{ fontSize: 12 }}>
            {club.address}
          </span>
          <span style={{ color: C.lime, fontSize: 11, fontWeight: 800 }}>
            QR DO BACKEND CẤP · DÀNH CHO CỔNG/NHÂN VIÊN QUÉT
          </span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 10,
              paddingTop: 10,
              borderTop: '1px solid #2c3133',
              fontSize: 12,
            }}
          >
            <div>
              <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                CỔNG BARRIER
              </div>
              <div style={{ color: C.mint, fontWeight: 800, marginTop: 2 }}>
                SẴN SÀNG QUÉT
              </div>
            </div>
            <div>
              <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                MẬT ĐỘ HIỆN TẠI
              </div>
              <div style={{ color: C.text, fontWeight: 700, marginTop: 2 }}>
                {currentCount !== null
                  ? `${currentCount} người đang tập`
                  : 'Đang cập nhật...'}
              </div>
            </div>
          </div>
        </section>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            marginBottom: 14,
          }}
        >
          <button type="button" className="qa-chip" data-active="true">
            MÃ CÁ NHÂN
          </button>
          <button
            type="button"
            className="qa-chip"
            disabled
            title="Mã khách mời sẽ được hỗ trợ sau."
          >
            MÃ KHÁCH MỜI (+1)
          </button>
        </div>
        <p className="qa-muted" style={{ fontSize: 11, margin: '-6px 0 14px' }}>
          Mã khách mời sẽ được hỗ trợ sau.
        </p>

        {loading && !token ? (
          <div className="qa-card" style={{ textAlign: 'center', padding: 28 }}>
            <p className="qa-muted">Đang khởi tạo mã QR bảo mật…</p>
          </div>
        ) : error || !token ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12, textAlign: 'center' }}>
            <h2 className="qa-h2">Không thể cấp mã QR</h2>
            <p className="qa-error-text">
              {error || 'Bạn chưa có gói tập đang hoạt động.'}
            </p>
            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => void requestToken()}
            >
              THỬ LẠI
            </button>
          </div>
        ) : (
          <section
            className="qa-card"
            style={{
              display: 'grid',
              gap: 14,
              textAlign: 'center',
              borderColor: '#48552d',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="qa-kicker">MEMBER PASS</span>
              <span className="qa-tabular" style={{ color: C.mint, fontWeight: 800, fontSize: 12 }}>
                #QA-{token.DangKyID}
              </span>
            </div>

            <QrCodeView
              value={token.token}
              size={224}
              backgroundColor="#ffffff"
              color="#0c0e11"
              ecl="M"
              ariaLabel={`QR token ${token.token}`}
            />

            <div className="qa-tabular" style={{ color: C.lime, fontWeight: 800, fontSize: 13 }}>
              ↻ LÀM MỚI BẢO MẬT: {secondsLeft}s
            </div>

            {token.shortCode ? (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 12,
                  backgroundColor: C.surfaceLowest,
                }}
              >
                <div className="qa-muted" style={{ fontSize: 10, fontWeight: 800 }}>
                  MÃ NHẬP TAY
                </div>
                <div
                  className="qa-tabular"
                  style={{
                    color: C.text,
                    fontSize: 20,
                    fontWeight: 800,
                    letterSpacing: 3,
                    userSelect: 'all',
                  }}
                >
                  {token.shortCode}
                </div>
              </div>
            ) : null}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              <button
                type="button"
                className="qa-icon-btn"
                disabled
                aria-label="Đèn pin chưa hỗ trợ trên trình duyệt"
              >
                <AppIcon name="flashlight-outline" size={18} color={C.muted} />
              </button>
              <button
                type="button"
                className="qa-icon-btn"
                aria-label="Gợi ý tăng độ sáng màn hình"
                onClick={() =>
                  setNotice(
                    'Thiết bị chưa có API điều khiển độ sáng. Hãy tăng sáng trong cài đặt nhanh.'
                  )
                }
              >
                <AppIcon name="sunny-outline" size={18} color={C.lime} />
              </button>
              <button
                type="button"
                className="qa-icon-btn"
                aria-label="Làm mới mã QR ngay"
                onClick={() => {
                  setToken(null);
                  void requestToken();
                }}
              >
                <AppIcon name="refresh" size={18} color={C.lime} />
              </button>
            </div>

            {notice ? (
              <div className="qa-banner-success" style={{ textAlign: 'left' }}>
                {notice}
              </div>
            ) : null}

            <div style={{ color: C.mint, fontSize: 11, fontWeight: 800 }}>
              ♢ MÃ QR ĐƯỢC BACKEND KÝ
            </div>
            <p className="qa-muted" style={{ margin: 0, fontSize: 12 }}>
              Mã hết hạn sau {token.expiresIn} giây và tự động làm mới. Chỉ cổng hoặc nhân viên mới thực hiện scan check-in.
            </p>
          </section>
        )}

        <section className="qa-card-low" style={{ marginTop: 18, display: 'grid', gap: 10 }}>
          <div className="qa-kicker">QUY TRÌNH VÀO PHÒNG</div>
          {[
            'Đưa mã trước mắt đọc cảm biến',
            'Đợi tín hiệu đèn xanh và tiếng bíp',
            'Nhận thông báo tủ đồ Smart Locker',
          ].map((step, i) => (
            <div key={step} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13 }}>
              <span
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: '#232a18',
                  color: C.lime,
                  fontWeight: 800,
                  fontSize: 12,
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0,
                }}
              >
                {i + 1}
              </span>
              <span>{step}</span>
            </div>
          ))}
        </section>

        <button
          type="button"
          className="qa-btn-secondary"
          style={{ marginTop: 16 }}
          onClick={() => navigate('/check-in-history')}
        >
          LỊCH SỬ VÀO CỔNG
        </button>
      </main>
    </div>
  );
}
