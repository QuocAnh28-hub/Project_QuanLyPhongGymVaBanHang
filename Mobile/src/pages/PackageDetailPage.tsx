import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppIcon } from '@/components/AppIcon';
import { ModalDialog } from '@/components/ModalDialog';
import { SubPageHeader } from '@/components/SubPageHeader';
import { useUiFeedback } from '@/components/UiFeedback';
import { diamondPackage, type PackageClass } from '@/constants/package-detail';
import { AuthColors as C } from '@/constants/theme';
import { usePageTitle } from '@/hooks/use-page-title';
import { copyToClipboard } from '@/lib/clipboard';
import { getActivePackageDetail, packageFromApiDetail } from '@/lib/package-api';
import { formatVND, periodLabel } from '@/lib/package-logic';
import type { GymPackage } from '@/lib/packages';

export default function PackageDetailPage() {
  usePageTitle('Chi tiết gói tập');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { toast } = useUiFeedback();

  const packageId = Number(params.get('id'));
  const validPackageId = Number.isInteger(packageId) && packageId > 0;
  const preferredMonths = Number(params.get('duration'));
  const renewal = params.get('renewal') || '';

  const [item, setItem] = useState<GymPackage | null>(null);
  const [loading, setLoading] = useState(validPackageId);
  const [error, setError] = useState(validPackageId ? '' : 'Mã gói tập không hợp lệ.');
  const [reloadVersion, setReloadVersion] = useState(0);
  const [selectedDurationId, setSelectedDurationId] = useState<number | undefined>(
    undefined
  );
  const [selectedClass, setSelectedClass] = useState<PackageClass | null>(null);

  useEffect(() => {
    if (!validPackageId) return;
    let active = true;
    setLoading(true);
    setError('');
    getActivePackageDetail(packageId)
      .then((detail) => {
        if (!active) return;
        const mapped = packageFromApiDetail(detail);
        setItem(mapped);
        const match =
          mapped.durations.find((row) => row.months === preferredMonths) ??
          mapped.durations[0];
        setSelectedDurationId(match?.durationId);
      })
      .catch((caught) => {
        if (!active) return;
        setItem(null);
        setError(
          caught instanceof Error
            ? caught.message
            : 'Không tải được chi tiết gói tập từ API.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [packageId, validPackageId, preferredMonths, reloadVersion]);

  const option =
    item?.durations.find((row) => row.durationId === selectedDurationId) ??
    item?.durations[0];

  async function handleShare() {
    if (!item || !option) {
      toast('Gói tập chưa cấu hình thời hạn đăng ký.');
      return;
    }
    const text = `${item.name} | QA-Gym\n${option.months} tháng${
      option.bonusMonths ? ` + ${option.bonusMonths} tháng tặng` : ''
    }\n${formatVND(option.monthlyPrice)}/tháng\nTổng ${formatVND(option.totalPrice)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${item.name} | QA-Gym`, text });
      } else if (await copyToClipboard(text)) {
        toast('Đã sao chép thông tin gói tập.');
      } else {
        toast('Không thể mở chia sẻ trên thiết bị này.');
      }
    } catch {
      toast('Không thể mở chia sẻ trên thiết bị này.');
    }
  }

  return (
    <div style={{ minHeight: '100dvh', backgroundColor: '#0c0f10' }}>
      <main className="qa-subpage-main" style={{ paddingBottom: 120 }}>
        <SubPageHeader
          title="CHI TIẾT GÓI TẬP"
          fallbackTo="/packages"
          rightSlot={
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="qa-icon-btn"
                aria-label="Trợ giúp"
                onClick={() => toast('Lễ tân QA-Gym: 1900 8899')}
              >
                <AppIcon name="help-circle-outline" size={18} color={C.muted} />
              </button>
              <button
                type="button"
                className="qa-icon-btn"
                aria-label="Chia sẻ"
                onClick={() => void handleShare()}
              >
                <AppIcon name="share-outline" size={18} color={C.muted} />
              </button>
              <button
                type="button"
                className="qa-icon-btn"
                aria-label="Hồ sơ"
                onClick={() => navigate('/profile')}
              >
                <AppIcon name="person-circle-outline" size={18} color={C.lime} />
              </button>
            </div>
          }
        />

        {loading ? (
          <p className="qa-muted">Đang tải gói tập...</p>
        ) : error || !item ? (
          <div className="qa-card" style={{ display: 'grid', gap: 12 }}>
            <p className="qa-error-text">{error || 'Không tìm thấy gói tập.'}</p>
            <div style={{ display: 'flex', gap: 10 }}>
              {validPackageId ? (
                <button
                  type="button"
                  className="qa-btn-primary"
                  onClick={() => setReloadVersion((v) => v + 1)}
                >
                  THỬ LẠI
                </button>
              ) : null}
              <button
                type="button"
                className="qa-btn-secondary"
                onClick={() => navigate('/packages', { replace: true })}
              >
                VỀ GÓI TẬP
              </button>
            </div>
          </div>
        ) : (
          <div className="qa-stack" style={{ gap: 18 }}>
            <section
              style={{
                position: 'relative',
                borderRadius: 18,
                overflow: 'hidden',
                minHeight: 210,
                border: '1px solid #2c3133',
              }}
            >
              <img
                src={item.hero}
                alt={item.name}
                fetchPriority="high"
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
                    'linear-gradient(180deg, rgba(12,15,16,0.22) 0%, rgba(12,15,16,0.94) 100%)',
                }}
              />
              <div
                style={{
                  position: 'relative',
                  zIndex: 1,
                  padding: 18,
                  minHeight: 210,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span
                    className="qa-chip"
                    data-active="true"
                    style={{ fontSize: 11, minHeight: 28, padding: '4px 10px' }}
                  >
                    {item.popular ? 'PHỔ BIẾN NHẤT' : item.tier}
                  </span>
                  <span
                    className="qa-chip"
                    style={{ fontSize: 11, minHeight: 28, padding: '4px 10px' }}
                  >
                    {item.accessHours
                      ? `${item.accessHours.from} - ${item.accessHours.to}`
                      : '24/7'}
                  </span>
                </div>
                <div>
                  <h2 className="qa-h1" style={{ fontSize: 24, marginBottom: 6 }}>
                    {item.name}
                  </h2>
                  <p style={{ margin: 0, color: '#d0d7c9', fontSize: 13 }}>
                    {item.description}
                  </p>
                </div>
              </div>
            </section>

            {option ? (
              <section className="qa-card" style={{ display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                  <strong
                    className="qa-tabular"
                    style={{ fontSize: 28, color: C.lime }}
                  >
                    {formatVND(option.monthlyPrice)}
                  </strong>
                  <span className="qa-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                    / THÁNG
                  </span>
                  {option.baseAmount > option.totalPrice ? (
                    <span
                      className="qa-tabular"
                      style={{
                        color: '#7d867e',
                        fontSize: 13,
                        textDecoration: 'line-through',
                      }}
                    >
                      {formatVND(option.baseAmount)}
                    </span>
                  ) : null}
                </div>
                <span
                  style={{
                    justifySelf: 'start',
                    padding: '4px 10px',
                    borderRadius: 9999,
                    backgroundColor: '#232a18',
                    color: C.mint,
                    fontSize: 11,
                    fontWeight: 800,
                  }}
                >
                  {option.discountLabel}
                </span>
              </section>
            ) : null}

            <section>
              <div className="qa-kicker" style={{ marginBottom: 10 }}>
                THỜI HẠN ĐÓNG GÓI
              </div>
              {item.durations.length === 0 ? (
                <p className="qa-muted">Chưa cấu hình thời hạn đăng ký.</p>
              ) : (
                <div className="qa-hscroll">
                  {item.durations.map((row) => {
                    const selected = row.durationId === option?.durationId;
                    return (
                      <button
                        key={row.durationId ?? row.months}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setSelectedDurationId(row.durationId)}
                        style={{
                          minWidth: 132,
                          flexShrink: 0,
                          padding: 14,
                          borderRadius: 14,
                          border: `1.5px solid ${selected ? C.lime : '#2c3133'}`,
                          backgroundColor: selected ? '#232a18' : C.surface,
                          textAlign: 'left',
                          display: 'grid',
                          gap: 4,
                        }}
                      >
                        {row.badge ? (
                          <span style={{ color: C.lime, fontSize: 10, fontWeight: 800 }}>
                            {row.badge}
                          </span>
                        ) : null}
                        <strong style={{ color: C.text, fontSize: 16 }}>
                          {row.months} Tháng
                        </strong>
                        <span style={{ color: C.mint, fontSize: 12, fontWeight: 700 }}>
                          {row.subtitle}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 10,
                }}
              >
                <span className="qa-kicker">ĐẶC QUYỀN {item.tier}</span>
                <span className="qa-muted" style={{ fontSize: 12, fontWeight: 700 }}>
                  {item.privileges.length} quyền lợi
                </span>
              </div>
              {item.privileges.length === 0 ? (
                <p className="qa-muted">Chưa có quyền lợi được cấu hình.</p>
              ) : (
                <div style={{ display: 'grid', gap: 10 }}>
                  {item.privileges.map((priv) => (
                    <div
                      key={priv.id}
                      className="qa-card-low"
                      style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}
                    >
                      <AppIcon name={priv.icon} size={20} color={C.lime} />
                      <div style={{ flex: 1, display: 'grid', gap: 4 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                          <strong style={{ color: C.text, fontSize: 14 }}>{priv.title}</strong>
                          {priv.badge ? (
                            <span style={{ color: C.mint, fontSize: 11, fontWeight: 700 }}>
                              {priv.badge}
                            </span>
                          ) : null}
                        </div>
                        <span className="qa-muted" style={{ fontSize: 12 }}>
                          {priv.description}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 10,
                }}
              >
                <span className="qa-kicker">LỚP GROUP-X &amp; YOGA ĐI KÈM</span>
                <span style={{ color: C.mint, fontSize: 12, fontWeight: 800 }}>
                  100% Free
                </span>
              </div>
              <div className="qa-hscroll">
                {diamondPackage.classes.map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => setSelectedClass(cls)}
                    style={{
                      width: 210,
                      flexShrink: 0,
                      padding: 0,
                      borderRadius: 14,
                      overflow: 'hidden',
                      border: '1px solid #2c3133',
                      backgroundColor: C.surface,
                      textAlign: 'left',
                    }}
                  >
                    <img
                      src={cls.image}
                      alt={cls.name}
                      loading="lazy"
                      style={{ width: '100%', height: 116, objectFit: 'cover' }}
                    />
                    <div style={{ padding: 12, display: 'grid', gap: 4 }}>
                      <span style={{ color: C.lime, fontSize: 10, fontWeight: 800 }}>
                        {cls.tag}
                      </span>
                      <strong style={{ color: C.text, fontSize: 14 }}>{cls.name}</strong>
                      <span className="qa-muted" style={{ fontSize: 11 }}>
                        ◷ {cls.minutes} Phút · {cls.kcal} kcal
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="qa-card-low" style={{ display: 'grid', gap: 12 }}>
              <div className="qa-kicker">CAM KẾT &amp; CHÍNH SÁCH LINH HOẠT</div>
              {diamondPackage.policies.map((policy) => (
                <div key={policy.id} style={{ display: 'flex', gap: 10 }}>
                  <AppIcon name={policy.icon} size={20} color={C.mint} />
                  <div style={{ display: 'grid', gap: 2 }}>
                    <strong style={{ color: C.text, fontSize: 13 }}>{policy.title}</strong>
                    <span className="qa-muted" style={{ fontSize: 12 }}>
                      {policy.description}
                    </span>
                  </div>
                </div>
              ))}
            </section>
          </div>
        )}
      </main>

      {item ? (
        <div
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 35,
            backgroundColor: 'rgba(17, 19, 22, 0.96)',
            borderTop: '1px solid #2c3133',
            padding: '12px 16px calc(12px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div
            style={{
              maxWidth: 560,
              margin: '0 auto',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div style={{ color: C.muted, fontSize: 10, fontWeight: 800 }}>
                TỔNG ƯỚC TÍNH
              </div>
              <div
                className="qa-tabular"
                style={{ color: C.lime, fontSize: 18, fontWeight: 800 }}
              >
                {option ? formatVND(option.totalPrice) : 'Chưa có thời hạn'}
              </div>
              {option ? (
                <div className="qa-muted" style={{ fontSize: 11 }}>
                  {periodLabel(option)}
                </div>
              ) : null}
            </div>
            <button
              type="button"
              className="qa-btn-primary"
              style={{ width: 'auto', minWidth: 156 }}
              disabled={item.availability !== 'active' || !option}
              onClick={() => {
                if (!option?.durationId) return;
                const qs = new URLSearchParams({
                  packageId: String(item.apiId),
                  durationId: String(option.durationId),
                  ...(renewal ? { renewal } : {}),
                });
                navigate(`/package-enrollment?${qs.toString()}`);
              }}
            >
              {!option
                ? 'CHƯA CÓ THỜI HẠN'
                : item.availability !== 'active'
                  ? 'CHƯA MỞ BÁN'
                  : 'ĐĂNG KÝ NGAY'}
            </button>
          </div>
        </div>
      ) : null}

      <ModalDialog
        open={Boolean(selectedClass)}
        title={selectedClass?.name}
        onClose={() => setSelectedClass(null)}
      >
        {selectedClass ? (
          <div style={{ display: 'grid', gap: 12 }}>
            <img
              src={selectedClass.image}
              alt={selectedClass.name}
              style={{
                width: '100%',
                height: 170,
                objectFit: 'cover',
                borderRadius: 12,
              }}
            />
            <p style={{ margin: 0, color: C.muted, fontSize: 14, lineHeight: 1.6 }}>
              {selectedClass.description}
            </p>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
              <span className="qa-muted">
                Thời lượng: <strong style={{ color: C.text }}>{selectedClass.minutes} phút</strong>
              </span>
              <span className="qa-muted">
                Năng lượng: <strong style={{ color: C.lime }}>{selectedClass.kcal} kcal</strong>
              </span>
            </div>
            <button
              type="button"
              className="qa-btn-primary"
              onClick={() => setSelectedClass(null)}
            >
              ĐÓNG
            </button>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
