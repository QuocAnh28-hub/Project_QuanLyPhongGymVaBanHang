import { useNavigate } from 'react-router-dom';
import gymHeroFallback from '@/assets/auth/login/gym-hero.jpg';
import AppHeader from '@/components/AppHeader';
import { AppIcon } from '@/components/AppIcon';
import GymCrowdingCard from '@/components/GymCrowdingCard';
import GymEquipmentSection from '@/components/GymEquipmentCard';
import PendingPackageNotice from '@/components/PendingPackageNotice';
import { PwaInstallCard } from '@/components/PwaInstallCard';
import { usePageTitle } from '@/hooks/use-page-title';

const images = {
  hero: 'https://images.unsplash.com/photo-1534438327276-14e500c3a48?w=1200&q=85',
  strength: 'https://images.unsplash.com/photo-1581009146145-b5ef050c2e1e?w=700&q=85',
  hiit: 'https://images.unsplash.com/photo-1517836357463-d25dfeac3438?w=900&q=85',
  yoga: 'https://images.unsplash.com/photo-1545205597-3d9d02c29597?w=700&q=85',
};

const amenities = [
  { icon: 'checkmark-circle-outline', value: '100+', label: 'Thiết bị tối tân', color: '#d9ff00' },
  { icon: 'flame-outline', value: 'Sauna & Spa', label: 'Không gian thư giãn', color: '#8cebd2' },
  { icon: 'body', value: 'InBody 770', label: 'Đo cơ thể miễn phí', color: '#8fb7ff' },
  { icon: 'cafe-outline', value: 'Free Bar', label: 'Nạp năng lượng lành mạnh', color: '#d9ff00' },
] as const;

const zones = [
  {
    name: 'Cardio Hi-Tech Zone',
    tag: 'NHIỆT ĐỘ 24°C',
    subtitle: 'Máy chạy bộ và thiết bị tập tim mạch',
    image: images.hiit,
  },
  {
    name: 'Free Weights',
    tag: 'TẦNG 2',
    subtitle: 'Khu vực tạ tự do chuyên nghiệp',
    image: images.strength,
  },
  {
    name: 'Mind & Body',
    tag: 'YÊN TĨNH',
    subtitle: 'Yoga, stretching và thiền',
    image: images.yoga,
  },
] as const;

export default function HomePage() {
  usePageTitle('Tổng quan');
  const navigate = useNavigate();

  return (
    <div>
      <AppHeader />
      <PendingPackageNotice />

      <div className="qa-stack" style={{ gap: 16 }}>
        <button
          type="button"
          onClick={() => navigate('/ai-chat')}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            padding: 14,
            borderRadius: 14,
            border: '1px solid #48552d',
            backgroundColor: '#1c2417',
            textAlign: 'left',
          }}
        >
          <span
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              backgroundColor: '#c3ff00',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <AppIcon name="sparkles" size={20} color="#101210" />
          </span>
          <span style={{ flex: 1, display: 'grid', gap: 2 }}>
            <strong style={{ color: '#f2f6ea', fontSize: 15 }}>
              Trợ lý AI QA-Gym
            </strong>
            <span style={{ color: '#aeb59e', fontSize: 12 }}>
              Hỏi đáp về gói tập, sản phẩm và hội viên
            </span>
          </span>
          <AppIcon name="chevron-forward" size={18} color="#c3ff00" />
        </button>

        <PwaInstallCard />

        <section aria-label="Lời chào" style={{ paddingTop: 4 }}>
          <div className="qa-kicker" style={{ marginBottom: 6 }}>
            Chào mừng đến với QA-Gym
          </div>
          <h1 className="qa-h1">Sẵn sàng bứt phá?</h1>
          <p className="qa-muted" style={{ margin: '6px 0 0', fontSize: 14 }}>
            Hôm nay là một ngày tuyệt vời để chăm sóc cơ thể.
          </p>
        </section>

        <section
          aria-label="Ưu đãi đặc biệt"
          style={{
            position: 'relative',
            borderRadius: 18,
            overflow: 'hidden',
            minHeight: 230,
            backgroundColor: '#1a1c1f',
            border: '1px solid #2c322c',
          }}
        >
          <img
            src={images.hero}
            alt="Không gian tập luyện không giới hạn QA-Gym"
            fetchPriority="high"
            onError={(e) => {
              if (e.currentTarget.src !== gymHeroFallback) {
                e.currentTarget.src = gymHeroFallback;
              }
            }}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
            }}
          />
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(16,18,16,0.35) 0%, rgba(16,18,16,0.92) 100%)',
            }}
          />
          <div
            style={{
              position: 'relative',
              zIndex: 1,
              padding: 20,
              display: 'grid',
              gap: 10,
              minHeight: 230,
              alignContent: 'end',
            }}
          >
            <span className="qa-kicker" style={{ fontSize: 11 }}>
              ✦ ƯU ĐÃI ĐẶC BIỆT
            </span>
            <h2
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: 26,
                lineHeight: 1.15,
                color: '#f5f9ed',
              }}
            >
              Tập luyện
              <br />
              không giới hạn
            </h2>
            <p style={{ margin: 0, color: '#d0d7c9', fontSize: 13 }}>
              Trải nghiệm toàn bộ tiện ích cao cấp
            </p>
            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => navigate('/packages')}
              style={{ marginTop: 4 }}
            >
              Xem gói hội viên →
            </button>
          </div>
        </section>

        <GymCrowdingCard />

        <section aria-label="Khám phá tiện ích" className="qa-lazy-section">
          <h2 className="qa-h2" style={{ marginBottom: 12 }}>
            Khám phá tiện ích
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 10,
            }}
          >
            {amenities.map((item) => (
              <div
                key={item.value}
                style={{
                  padding: 14,
                  borderRadius: 14,
                  backgroundColor: '#1c211d',
                  border: '1px solid #2c322c',
                  display: 'grid',
                  gap: 6,
                }}
              >
                <AppIcon name={item.icon} size={22} color={item.color} />
                <div
                  className="qa-tabular"
                  style={{ fontSize: 18, fontWeight: 800, color: '#f2f6ea' }}
                >
                  {item.value}
                </div>
                <div style={{ fontSize: 12, color: '#9ca599' }}>{item.label}</div>
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Khu vực luyện tập" className="qa-lazy-section">
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              marginBottom: 12,
            }}
          >
            <h2 className="qa-h2">Khu vực luyện tập</h2>
            <span style={{ color: '#c9ed00', fontSize: 12, fontWeight: 700 }}>
              3 khu vực
            </span>
          </div>
          <div className="qa-hscroll">
            {zones.map((zone) => (
              <article
                key={zone.name}
                style={{
                  width: 240,
                  flexShrink: 0,
                  borderRadius: 14,
                  overflow: 'hidden',
                  backgroundColor: '#1c211d',
                  border: '1px solid #2c322c',
                }}
              >
                <img
                  src={zone.image}
                  alt={zone.name}
                  loading="lazy"
                  onError={(e) => {
                    if (e.currentTarget.src !== gymHeroFallback) {
                      e.currentTarget.src = gymHeroFallback;
                    }
                  }}
                  style={{ width: '100%', height: 128, objectFit: 'cover' }}
                />
                <div style={{ padding: 14, display: 'grid', gap: 4 }}>
                  <span style={{ color: '#c3f400', fontSize: 10, fontWeight: 800 }}>
                    {zone.tag}
                  </span>
                  <h3 style={{ margin: 0, color: '#f0f4e8', fontSize: 15, fontWeight: 800 }}>
                    {zone.name}
                  </h3>
                  <p style={{ margin: 0, color: '#aeb59e', fontSize: 12, lineHeight: 1.45 }}>
                    {zone.subtitle}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <div className="qa-lazy-section">
          <GymEquipmentSection />
        </div>

        <section
          aria-label="Lịch hoạt động và Lối tắt nhanh"
          className="qa-lazy-section"
          style={{
            padding: 16,
            borderRadius: 16,
            backgroundColor: '#1b201c',
            border: '1px solid #2c322c',
            display: 'grid',
            gap: 10,
          }}
        >
          <h2 className="qa-h2">Lịch hoạt động &amp; Lối tắt nhanh</h2>
          {[
            {
              tag: 'PT 1-1',
              title: 'Đặt lịch Huấn luyện viên',
              desc: 'Chọn PT & khung giờ trống trực tiếp',
              action: 'Xem PT →',
              to: '/pt',
            },
            {
              tag: '24/7',
              title: 'Thẻ hội viên QA-Gym',
              desc: 'Đăng ký mới hoặc gia hạn trực tuyến',
              action: 'Gói tập →',
              to: '/packages',
            },
            {
              tag: 'QR',
              title: 'Cổng check-in tự động',
              desc: 'Xuất mã QR động tại Khoái Châu, Hưng Yên',
              action: 'Mở QR →',
              to: '/check-in-pass',
            },
          ].map((row) => (
            <button
              key={row.tag}
              type="button"
              onClick={() => navigate(row.to)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: 12,
                borderRadius: 12,
                backgroundColor: '#121614',
                border: '1px solid #29312b',
                textAlign: 'left',
              }}
            >
              <span
                className="qa-tabular"
                style={{
                  minWidth: 48,
                  height: 36,
                  borderRadius: 8,
                  backgroundColor: '#232a18',
                  color: '#c3f400',
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                {row.tag}
              </span>
              <span style={{ flex: 1, display: 'grid', gap: 2 }}>
                <strong style={{ color: '#f2f6ea', fontSize: 13 }}>{row.title}</strong>
                <span style={{ color: '#9ca599', fontSize: 12 }}>{row.desc}</span>
              </span>
              <span style={{ color: '#c3f400', fontSize: 12, fontWeight: 700 }}>
                {row.action}
              </span>
            </button>
          ))}
        </section>

        <section
          aria-label="Đăng ký trải nghiệm"
          style={{
            padding: 18,
            borderRadius: 16,
            backgroundColor: '#182018',
            border: '1px solid #35412e',
            display: 'grid',
            gap: 8,
            textAlign: 'center',
          }}
        >
          <span aria-hidden="true" style={{ fontSize: 20 }}>
            ♨
          </span>
          <div className="qa-kicker" style={{ fontSize: 11 }}>
            TRẢI NGHIỆM KHÁC BIỆT MỖI NGÀY
          </div>
          <h2 className="qa-h2">Đăng ký trải nghiệm</h2>
          <p className="qa-muted" style={{ margin: 0 }}>
            Tận hưởng đầy đủ tiện ích cao cấp và cảm nhận sự thay đổi.
          </p>
          <button
            type="button"
            className="qa-btn-primary"
            onClick={() => navigate('/packages')}
            style={{ marginTop: 6 }}
          >
            ĐĂNG KÝ TẬP NGAY →
          </button>
          <div style={{ color: '#8f9b92', fontSize: 11, marginTop: 4 }}>
            ⌁ Áp dụng cho hội viên mới • Điều kiện áp dụng
          </div>
        </section>
      </div>

      <button
        type="button"
        onClick={() => navigate('/check-in-pass')}
        aria-label="Mở mã QR check-in"
        title="Mở màn hình mã QR để vào phòng tập"
        style={{
          position: 'fixed',
          right: 'max(18px, calc((100vw - var(--shell-max)) / 2 + 16px))',
          bottom: 'calc(var(--tabbar-height) + env(safe-area-inset-bottom, 0px) + 14px)',
          zIndex: 45,
          width: 52,
          height: 52,
          borderRadius: 26,
          border: '2px solid #101210',
          backgroundColor: '#c3ff00',
          color: '#101210',
          display: 'grid',
          placeItems: 'center',
          boxShadow: '0 8px 24px rgba(195, 255, 0, 0.3)',
        }}
      >
        <AppIcon name="qrcode-scan" size={24} color="#101210" />
      </button>
    </div>
  );
}
