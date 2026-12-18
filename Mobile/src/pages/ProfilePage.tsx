import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import avatarFallbackPng from '@/assets/images/avatar-fallback.png';
import AppHeader from '@/components/AppHeader';
import { AppIcon } from '@/components/AppIcon';
import BackendImage from '@/components/BackendImage';
import { ModalDialog } from '@/components/ModalDialog';
import PendingPackageNotice from '@/components/PendingPackageNotice';
import { PwaInstallCard } from '@/components/PwaInstallCard';
import { useUiFeedback } from '@/components/UiFeedback';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { getCheckInHistory } from '@/lib/check-in-api';
import { isCompleted } from '@/lib/check-in-summary';
import { getCurrentMembership, type CurrentMembership } from '@/lib/membership-api';
import { getActivePackageDetail, packageFromApiDetail } from '@/lib/package-api';
import { startOfDay } from '@/lib/package-logic';
import type { GymPackage } from '@/lib/packages';
import {
  getMemberProfile,
  updateMemberProfile,
  type MemberProfile,
} from '@/lib/profile-api';
import { getMyPTBookings } from '@/lib/pt-api';

const EMPTY_FORM = {
  HoTen: '',
  SoDienThoai: '',
  NgaySinh: '',
  GioiTinh: '',
  DiaChi: '',
  ChieuCao: '',
  CanNang: '',
  MucTieuTheHinh: '',
};

export default function ProfilePage() {
  usePageTitle('Hồ sơ cá nhân');
  const navigate = useNavigate();
  const { logout, user, refreshUser } = useAuth();
  const { alert } = useUiFeedback();
  const baseId = useId();

  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [activeMembership, setActiveMembership] = useState<CurrentMembership | null>(null);
  const [activePackage, setActivePackage] = useState<GymPackage | null>(null);
  const [checkInCount, setCheckInCount] = useState(0);
  const [ptSessionCount, setPtSessionCount] = useState(0);

  const loadProfile = useCallback(async () => {
    const accountId = user?.accountId;
    if (!accountId) return;
    setProfileError('');
    try {
      const data = await getMemberProfile(accountId);
      setProfile(data);
      setForm({
        HoTen: data.HoTen || '',
        SoDienThoai: data.SoDienThoai || '',
        NgaySinh: data.NgaySinh ? data.NgaySinh.slice(0, 10) : '',
        GioiTinh: data.GioiTinh || '',
        DiaChi: data.DiaChi || '',
        ChieuCao: data.ChieuCao !== null ? String(data.ChieuCao) : '',
        CanNang: data.CanNang !== null ? String(data.CanNang) : '',
        MucTieuTheHinh: data.MucTieuTheHinh || '',
      });
    } catch (caught) {
      setProfileError(
        caught instanceof Error ? caught.message : 'Không tải được hồ sơ'
      );
    }
  }, [user?.accountId]);

  const loadOverview = useCallback(async () => {
    const accountId = user?.accountId;
    if (!accountId) return;
    try {
      const [membership, checkIns, ptBookings] = await Promise.all([
        getCurrentMembership(accountId).catch(() => null),
        getCheckInHistory(accountId).catch(() => []),
        getMyPTBookings(accountId).catch(() => []),
      ]);
      setActiveMembership(membership);
      setCheckInCount(checkIns.filter(isCompleted).length);
      setPtSessionCount(
        ptBookings.filter((b) => b.TrangThai === 'CONFIRMED' || b.TrangThai === 'COMPLETED')
          .length
      );
      if (membership?.GoiTapID) {
        const pkg = await getActivePackageDetail(membership.GoiTapID)
          .then(packageFromApiDetail)
          .catch(() => null);
        setActivePackage(pkg);
      } else {
        setActivePackage(null);
      }
    } catch {
      setActiveMembership(null);
      setActivePackage(null);
    }
  }, [user?.accountId]);

  useEffect(() => {
    void loadProfile();
    void loadOverview();
  }, [loadProfile, loadOverview]);

  const today = startOfDay(new Date());
  const isUpcoming = activeMembership?.TinhTrangSuDung === 'UPCOMING';
  const startMs = activeMembership
    ? startOfDay(new Date(activeMembership.NgayBatDau)).getTime()
    : 0;
  const endMs = activeMembership
    ? startOfDay(new Date(activeMembership.NgayKetThuc)).getTime()
    : 0;
  const todayMs = today.getTime();
  const startsInDays = activeMembership
    ? Math.max(0, Math.ceil((startMs - todayMs) / 86400000))
    : 0;
  const remainingDays = activeMembership
    ? Math.max(0, Math.ceil((endMs - todayMs) / 86400000))
    : 0;

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    if (!user?.accountId || !profile || saving) return;

    const cleanPhone = form.SoDienThoai.trim();
    const cleanDob = form.NgaySinh.trim();
    const heightNum = form.ChieuCao.trim() ? Number(form.ChieuCao) : null;
    const weightNum = form.CanNang.trim() ? Number(form.CanNang) : null;

    if (
      !form.HoTen.trim() ||
      (cleanPhone && !/^0\d{9,10}$/.test(cleanPhone)) ||
      (cleanDob && !/^\d{4}-\d{2}-\d{2}$/.test(cleanDob)) ||
      (form.GioiTinh && !['NAM', 'NU', 'KHAC'].includes(form.GioiTinh)) ||
      (heightNum !== null && (!Number.isFinite(heightNum) || heightNum <= 0 || heightNum > 999)) ||
      (weightNum !== null && (!Number.isFinite(weightNum) || weightNum <= 0 || weightNum > 999))
    ) {
      await alert(
        'Thông tin không hợp lệ',
        'Kiểm tra họ tên, số điện thoại, ngày sinh (YYYY-MM-DD), giới tính (NAM/NU/KHAC), chiều cao và cân nặng.'
      );
      return;
    }

    setSaving(true);
    try {
      const updated = await updateMemberProfile(user.accountId, {
        HoTen: form.HoTen.trim(),
        SoDienThoai: cleanPhone || null,
        NgaySinh: cleanDob || null,
        GioiTinh: form.GioiTinh || null,
        DiaChi: form.DiaChi.trim() || null,
        ChieuCao: heightNum,
        CanNang: weightNum,
        MucTieuTheHinh: form.MucTieuTheHinh.trim() || null,
      });
      setProfile(updated);
      await refreshUser();
      await alert('Thành công', 'Thông tin cá nhân đã được cập nhật.');
    } catch (caught) {
      await alert(
        'Không thể lưu',
        caught instanceof Error ? caught.message : 'Vui lòng thử lại.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <div>
      <AppHeader />
      <PendingPackageNotice />

      <div style={{ display: 'grid', gap: 16 }}>
        <PwaInstallCard />

        <section
          aria-label="Tổng quan hội viên"
          style={{
            padding: 18,
            borderRadius: 18,
            backgroundColor: '#171b18',
            border: '1px solid #2b322d',
            display: 'grid',
            gap: 14,
          }}
        >
          <div className="qa-kicker">♙ HỒ SƠ HỘI VIÊN</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <BackendImage
              value={profile?.AnhDaiDien ?? user?.avatar}
              fallback={avatarFallbackPng}
              alt={user?.name || 'Ảnh đại diện hội viên'}
              style={{
                width: 76,
                height: 76,
                borderRadius: 38,
                objectFit: 'cover',
                border: '2px solid #d9ff00',
                flexShrink: 0,
              }}
            />
            <div style={{ display: 'grid', gap: 4 }}>
              <h1 className="qa-h1" style={{ fontSize: 22 }}>
                {user?.name ?? 'Hội viên QA-Gym'}
              </h1>
              <span style={{ color: '#d9ff00', fontSize: 12, fontWeight: 800 }}>
                ✦ {activePackage?.tier ?? 'HỘI VIÊN QA-GYM'}
              </span>
              <span className="qa-muted" style={{ fontSize: 12 }}>
                ✉ {user?.email} · ☎ {user?.phone || 'Chưa cập nhật'}
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
            }}
          >
            {[
              { value: checkInCount, label: 'BUỔI TẬP' },
              { value: ptSessionCount, label: 'BUỔI PT' },
              {
                value: isUpcoming ? startsInDays : remainingDays,
                label: isUpcoming ? 'NGÀY ĐẾN KHI BẮT ĐẦU' : 'NGÀY CÒN LẠI',
              },
            ].map((stat) => (
              <div
                key={stat.label}
                style={{
                  padding: 10,
                  borderRadius: 12,
                  backgroundColor: '#202521',
                  textAlign: 'center',
                }}
              >
                <div
                  className="qa-tabular"
                  style={{ color: '#c3f400', fontSize: 20, fontWeight: 800 }}
                >
                  {stat.value}
                </div>
                <div style={{ color: '#aeb59e', fontSize: 10, fontWeight: 700, marginTop: 2 }}>
                  {stat.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-label="Thẻ thành viên hiện hành"
          style={{
            padding: 18,
            borderRadius: 18,
            backgroundColor: '#252c24',
            border: '1px solid #3f4b3a',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ color: '#aeb59e', fontSize: 11, fontWeight: 800 }}>
              THẺ THÀNH VIÊN HIỆN HÀNH
            </span>
            <span
              style={{
                padding: '3px 10px',
                borderRadius: 9999,
                backgroundColor: activeMembership ? '#354814' : '#2d3130',
                color: activeMembership ? '#d9ff00' : '#c4c9ac',
                fontSize: 10,
                fontWeight: 800,
              }}
            >
              {activeMembership
                ? isUpcoming
                  ? 'CHỜ KÍCH HOẠT'
                  : 'ĐANG HOẠT ĐỘNG'
                : 'CHƯA CÓ THẺ'}
            </span>
          </div>

          <div style={{ color: '#c3f400', fontSize: 11, fontWeight: 800 }}>
            {activePackage?.tier ?? 'QA-GYM MEMBERSHIP'}
          </div>
          <h2 className="qa-h2" style={{ fontSize: 18 }}>
            {activeMembership?.TenGoi.toUpperCase() ?? 'CHƯA CÓ GÓI TẬP HOẠT ĐỘNG'}
          </h2>

          {activeMembership ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 10, flexWrap: 'wrap' }}>
                <span className="qa-muted">
                  MÃ THẺ:{' '}
                  <strong className="qa-tabular" style={{ color: '#fff' }}>
                    QA-{activeMembership.DangKyID}
                  </strong>
                </span>
                <span className="qa-muted">
                  {new Date(activeMembership.NgayBatDau).toLocaleDateString('vi-VN')} →{' '}
                  {new Date(activeMembership.NgayKetThuc).toLocaleDateString('vi-VN')}{' '}
                  (Còn {remainingDays} ngày)
                </span>
              </div>

              {activePackage?.privileges?.length ? (
                <div>
                  <div style={{ fontSize: 11, color: '#aeb59e', fontWeight: 700, marginBottom: 6 }}>
                    ĐẶC QUYỀN BAO GỒM:
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {activePackage.privileges.slice(0, 4).map((p) => (
                      <span
                        key={p.id}
                        style={{
                          fontSize: 11,
                          padding: '4px 10px',
                          borderRadius: 9999,
                          backgroundColor: '#181e17',
                          color: '#d4ded1',
                        }}
                      >
                        ◉ {p.title}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          ) : (
            <p className="qa-muted" style={{ margin: 0 }}>
              Đơn chờ thanh toán không tạo mã vào cửa.
            </p>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button
              type="button"
              onClick={() => navigate('/check-in-pass')}
              style={{
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid #3c463b',
                backgroundColor: '#111411',
                color: '#f0f4ec',
                fontWeight: 800,
                fontSize: 12,
              }}
            >
              ▧ MÃ QR CHECK-IN
            </button>
            <button
              type="button"
              onClick={() => navigate('/membership-detail')}
              style={{
                minHeight: 44,
                borderRadius: 10,
                border: 0,
                backgroundColor: '#caff00',
                color: '#182000',
                fontWeight: 800,
                fontSize: 12,
              }}
            >
              GÓI TẬP CỦA TÔI
            </button>
          </div>
        </section>

        <div style={{ display: 'grid', gap: 10 }}>
          {[
            { icon: 'history', label: 'LỊCH SỬ CHECK-IN', aria: 'Xem lịch sử check-in', to: '/check-in-history' },
            { icon: 'calendar', label: 'LỊCH THUÊ PT', aria: 'Xem lịch thuê PT', to: '/pt-schedule' },
            { icon: 'shopping-bag', label: 'ĐƠN HÀNG CỦA TÔI', aria: 'Xem đơn hàng của tôi', to: '/orders' },
          ].map((btn) => (
            <button
              key={btn.to}
              type="button"
              aria-label={btn.aria}
              onClick={() => navigate(btn.to)}
              className="qa-btn-primary"
              style={{ justifyContent: 'space-between', padding: '12px 16px' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <AppIcon name={btn.icon} size={18} color="#182000" />
                <span>{btn.label}</span>
              </span>
              <AppIcon name="arrow-forward" size={16} color="#182000" />
            </button>
          ))}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '12px 14px',
            borderRadius: 12,
            backgroundColor: '#1a1e1c',
            border: '1px solid #2b322e',
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 800, color: '#e2e2e6' }}>
            ▣ LỊCH SỬ GIAO DỊCH GẦN ĐÂY
          </span>
          <button
            type="button"
            aria-label="Xem tất cả giao dịch"
            onClick={() => navigate('/transaction-history')}
            style={{
              minHeight: 34,
              padding: '4px 12px',
              borderRadius: 9999,
              border: '1px solid #566315',
              background: 'transparent',
              color: '#d9ff00',
              fontSize: 11,
              fontWeight: 800,
            }}
          >
            XEM TẤT CẢ
          </button>
        </div>

        <section
          aria-label="Cài đặt thông tin cá nhân"
          style={{
            padding: 18,
            borderRadius: 18,
            backgroundColor: '#1d221f',
            border: '1px solid #2b322e',
          }}
        >
          <h2 className="qa-h2" style={{ marginBottom: 14, fontSize: 15 }}>
            ♧ CÀI ĐẶT THÔNG TIN CÁ NHÂN
          </h2>

          {profileError ? (
            <button
              type="button"
              className="qa-banner-error"
              onClick={() => void loadProfile()}
              style={{ width: '100%', textAlign: 'left', marginBottom: 12 }}
            >
              {profileError} (Chạm để thử lại)
            </button>
          ) : null}

          {!profile && !profileError ? (
            <p className="qa-muted">Đang tải hồ sơ...</p>
          ) : null}

          <form onSubmit={saveProfile} style={{ display: 'grid', gap: 12 }}>
            <div>
              <label htmlFor={`${baseId}-name`} className="qa-label">
                HỌ VÀ TÊN
              </label>
              <input
                id={`${baseId}-name`}
                className="qa-input-standalone"
                value={form.HoTen}
                onChange={(e) => setForm((p) => ({ ...p, HoTen: e.target.value }))}
              />
            </div>

            <div>
              <label htmlFor={`${baseId}-email`} className="qa-label">
                EMAIL ĐĂNG NHẬP
              </label>
              <input
                id={`${baseId}-email`}
                className="qa-input-standalone"
                value={profile?.EmailDangNhap || user?.email || ''}
                readOnly
                disabled
                style={{ opacity: 0.65 }}
              />
            </div>

            <div>
              <label htmlFor={`${baseId}-phone`} className="qa-label">
                SỐ ĐIỆN THOẠI
              </label>
              <input
                id={`${baseId}-phone`}
                type="tel"
                inputMode="tel"
                className="qa-input-standalone"
                value={form.SoDienThoai}
                onChange={(e) => setForm((p) => ({ ...p, SoDienThoai: e.target.value }))}
              />
            </div>

            <div>
              <span className="qa-label" style={{ display: 'block', marginBottom: 6 }}>
                GIỚI TÍNH
              </span>
              <div style={{ display: 'flex', gap: 8 }} role="radiogroup" aria-label="Giới tính">
                {[
                  ['NAM', 'Nam'],
                  ['NU', 'Nữ'],
                  ['KHAC', 'Khác'],
                ].map(([code, label]) => {
                  const selected = form.GioiTinh === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className="qa-chip"
                      data-active={selected ? 'true' : undefined}
                      onClick={() =>
                        setForm((p) => ({
                          ...p,
                          GioiTinh: selected ? '' : code,
                        }))
                      }
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label htmlFor={`${baseId}-addr`} className="qa-label">
                ĐỊA CHỈ
              </label>
              <input
                id={`${baseId}-addr`}
                className="qa-input-standalone"
                value={form.DiaChi}
                onChange={(e) => setForm((p) => ({ ...p, DiaChi: e.target.value }))}
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 8,
              }}
            >
              <div>
                <label htmlFor={`${baseId}-height`} className="qa-label">
                  CHIỀU CAO (CM)
                </label>
                <input
                  id={`${baseId}-height`}
                  inputMode="numeric"
                  className="qa-input-standalone"
                  value={form.ChieuCao}
                  onChange={(e) => setForm((p) => ({ ...p, ChieuCao: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor={`${baseId}-weight`} className="qa-label">
                  CÂN NẶNG (KG)
                </label>
                <input
                  id={`${baseId}-weight`}
                  inputMode="decimal"
                  className="qa-input-standalone"
                  value={form.CanNang}
                  onChange={(e) => setForm((p) => ({ ...p, CanNang: e.target.value }))}
                />
              </div>
              <div>
                <label htmlFor={`${baseId}-dob`} className="qa-label">
                  NGÀY SINH
                </label>
                <input
                  id={`${baseId}-dob`}
                  placeholder="YYYY-MM-DD"
                  className="qa-input-standalone"
                  value={form.NgaySinh}
                  onChange={(e) => setForm((p) => ({ ...p, NgaySinh: e.target.value }))}
                />
              </div>
            </div>

            <div>
              <label htmlFor={`${baseId}-goal`} className="qa-label">
                MỤC TIÊU THỂ HÌNH
              </label>
              <input
                id={`${baseId}-goal`}
                className="qa-input-standalone"
                value={form.MucTieuTheHinh}
                onChange={(e) => setForm((p) => ({ ...p, MucTieuTheHinh: e.target.value }))}
              />
            </div>

            <button
              type="submit"
              className="qa-btn-primary"
              disabled={saving || !profile}
              style={{ marginTop: 4 }}
            >
              <AppIcon name="save" size={18} color="#182000" />
              <span>{saving ? 'ĐANG LƯU...' : 'CẬP NHẬT THÔNG TIN'}</span>
            </button>
          </form>
        </section>

        <section
          aria-label="Menu tài khoản"
          style={{
            borderRadius: 18,
            backgroundColor: '#1d221f',
            border: '1px solid #2b322e',
            overflow: 'hidden',
          }}
        >
          {[
            { icon: 'person-outline', label: 'Hồ sơ cá nhân', action: () => void loadProfile() },
            { icon: 'bell-o', label: 'Thông báo', action: () => navigate('/notifications') },
            { icon: 'credit-card', label: 'Lịch sử giao dịch', action: () => navigate('/transaction-history') },
            { icon: 'history', label: 'Đổi mật khẩu tài khoản', action: () => navigate('/password-change') },
            { icon: 'information-circle-outline', label: 'Chính sách bảo lưu thẻ tập', action: () => setShowPolicyModal(true) },
            { icon: 'bell-o', label: 'Cài đặt thông báo & Nhắc lịch tập', action: () => navigate('/notifications') },
          ].map((item, idx) => (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              style={{
                width: '100%',
                minHeight: 52,
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                background: 'transparent',
                border: 0,
                borderTop: idx > 0 ? '1px solid #29302c' : 'none',
                color: '#f0f4ec',
                textAlign: 'left',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}>
                <AppIcon name={item.icon} size={18} color="#c3f400" />
                <span>{item.label}</span>
              </span>
              <AppIcon name="chevron-right" size={16} color="#929d92" />
            </button>
          ))}
        </section>

        <button
          type="button"
          aria-label="Đăng xuất tài khoản"
          onClick={() => void handleLogout()}
          style={{
            minHeight: 50,
            borderRadius: 14,
            border: '1px solid #3c3f42',
            backgroundColor: '#292d30',
            color: '#ff8d82',
            fontWeight: 800,
            fontSize: 14,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
          }}
        >
          <AppIcon name="sign-out" size={18} color="#ff8d82" />
          <span>Đăng xuất tài khoản</span>
        </button>

        <p style={{ textAlign: 'center', color: '#7b847d', fontSize: 11, margin: 0 }}>
          QA-GYM APP V2.4.0 • BUILD FOR CHAMPIONS
        </p>
      </div>

      <ModalDialog
        open={showPolicyModal}
        title="CHÍNH SÁCH BẢO LƯU THẺ TẬP"
        onClose={() => setShowPolicyModal(false)}
      >
        <div style={{ display: 'grid', gap: 12, color: 'var(--muted)', fontSize: 14, lineHeight: 1.6 }}>
          <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8 }}>
            <li>Khách hàng được tùy chọn ngày kích hoạt thẻ linh hoạt tối đa 30 ngày kể từ ngày đăng ký.</li>
            <li>Khi mua gói mới hoặc gia hạn, hệ thống hỗ trợ xếp lịch sau khi hết gói hiện tại hoặc xác nhận kích hoạt ngay.</li>
            <li>Mọi yêu cầu bảo lưu đặc biệt vui lòng liên hệ trực tiếp quầy lễ tân QA-Gym Center - Khoái Châu, Hưng Yên để được hỗ trợ.</li>
          </ul>
          <button
            type="button"
            className="qa-btn-primary"
            onClick={() => setShowPolicyModal(false)}
          >
            ĐÃ HIỂU
          </button>
        </div>
      </ModalDialog>
    </div>
  );
}
