import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AppHeader from '@/components/AppHeader';
import { AppIcon } from '@/components/AppIcon';
import PendingPackageNotice from '@/components/PendingPackageNotice';
import { AuthColors as C } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { usePageTitle } from '@/hooks/use-page-title';
import { getOwnedMemberships } from '@/lib/membership-api';
import {
  getActivePackageDetail,
  getActivePackages,
  packageFromApi,
  packageFromApiDetail,
} from '@/lib/package-api';
import { formatVND } from '@/lib/package-logic';
import type { GymPackage, PrivilegeCode } from '@/lib/packages';

const comparisonRows: { label: string; code?: PrivilegeCode }[] = [
  { label: 'Khung giờ tập' },
  { label: 'Yoga', code: 'YOGA' },
  { label: 'Group-X', code: 'GROUP_X' },
  { label: 'Sauna', code: 'SAUNA' },
  { label: 'PT 1-1', code: 'PT_SESSION' },
  { label: 'Lounge & Detox', code: 'DETOX' },
  { label: 'InBody', code: 'INBODY' },
  { label: 'Guest pass', code: 'GUEST_PASS' },
  { label: 'Smart Locker', code: 'SMART_LOCKER' },
];

export default function PackagesPage() {
  usePageTitle('Gói tập');
  const navigate = useNavigate();
  const { user } = useAuth();
  const accountId = user?.accountId;

  const [selectedDuration, setSelectedDuration] = useState(0);
  const [displayPackages, setDisplayPackages] = useState<GymPackage[]>([]);
  const [ownedPackageIds, setOwnedPackageIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [apiError, setApiError] = useState('');

  const loadCatalog = useCallback(async () => {
    setApiError('');
    try {
      const apiRows = await getActivePackages();
      if (!apiRows.length) {
        setDisplayPackages([]);
        setApiError('Hiện chưa có gói tập đang mở.');
        return;
      }
      const details = await Promise.allSettled(
        apiRows.map((row) => getActivePackageDetail(row.GoiTapID))
      );
      const packagesList = apiRows.map((row, index) => {
        const detail = details[index];
        return detail.status === 'fulfilled'
          ? packageFromApiDetail(detail.value)
          : packageFromApi(row);
      });
      setDisplayPackages(packagesList);
      if (details.some((d) => d.status === 'rejected')) {
        setApiError('Một số gói chưa tải được thời hạn. Vui lòng mở lại màn hình.');
      }
    } catch (caught) {
      setDisplayPackages([]);
      setApiError(
        `${caught instanceof Error ? caught.message : 'Không kết nối được API gói tập'}.`
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOwned = useCallback(async () => {
    if (!accountId) {
      setOwnedPackageIds([]);
      return;
    }
    setError('');
    try {
      const owned = await getOwnedMemberships(accountId);
      const ids = [
        owned.current?.GoiTapID,
        ...owned.upcoming.map((item) => item.GoiTapID),
      ].filter((id): id is number => Boolean(id));
      setOwnedPackageIds([...new Set(ids)]);
    } catch {
      setError('Không thể tải thông tin gói đang sở hữu.');
    }
  }, [accountId]);

  useEffect(() => {
    void loadCatalog();
    void loadOwned();
  }, [loadCatalog, loadOwned]);

  const availableMonths = [
    ...new Set(
      displayPackages.flatMap((pkg) => pkg.durations.map((row) => row.months))
    ),
  ].sort((a, b) => a - b);

  const activeMonth = availableMonths.includes(selectedDuration)
    ? selectedDuration
    : (availableMonths[0] ?? 0);

  const comparePackages = displayPackages.slice(0, 3);

  function openPackage(pkg: GymPackage, owned: boolean) {
    if (owned) {
      navigate('/membership-detail');
      return;
    }
    if (pkg.availability !== 'active') return;
    navigate(`/package-detail?id=${pkg.apiId}&duration=${activeMonth}`);
  }

  return (
    <div>
      <AppHeader />
      <PendingPackageNotice />

      <section style={{ marginBottom: 18 }}>
        <div className="qa-kicker" style={{ marginBottom: 8 }}>
          ✦ ĐĂNG KÝ TẬP THỂ HÌNH 5 SAO
        </div>
        <h1 className="qa-h1" style={{ marginBottom: 8 }}>
          Các Gói Tập &amp; Thẻ Hội Viên
          <br />
          QA-Gym
        </h1>
        <p className="qa-muted" style={{ margin: 0 }}>
          Lựa chọn gói tập phù hợp với mục tiêu của bạn
        </p>
      </section>

      {availableMonths.length > 0 ? (
        <div
          className="qa-hscroll"
          role="tablist"
          aria-label="Chọn thời hạn gói"
          style={{
            padding: 6,
            borderRadius: 14,
            backgroundColor: '#1a1e20',
            marginBottom: 18,
          }}
        >
          {availableMonths.map((months) => {
            const active = months === activeMonth;
            return (
              <button
                key={months}
                type="button"
                role="tab"
                aria-selected={active}
                className="qa-chip"
                data-active={active ? 'true' : undefined}
                onClick={() => setSelectedDuration(months)}
              >
                {months} Tháng
              </button>
            );
          })}
        </div>
      ) : null}

      {error ? (
        <p className="qa-banner-error" style={{ marginBottom: 14 }}>
          {error}
        </p>
      ) : null}

      {apiError ? (
        <div className="qa-banner-error" style={{ marginBottom: 14, display: 'grid', gap: 10 }}>
          <span>{apiError}</span>
          <button
            type="button"
            className="qa-btn-secondary"
            style={{ width: 'auto', minHeight: 38, justifySelf: 'start' }}
            onClick={() => {
              setLoading(true);
              void loadCatalog();
            }}
          >
            THỬ LẠI
          </button>
        </div>
      ) : null}

      {loading ? (
        <p className="qa-muted">Đang tải danh sách gói tập...</p>
      ) : (
        <div className="qa-stack" style={{ gap: 16 }}>
          {displayPackages.map((item) => {
            const owned = ownedPackageIds.includes(item.apiId);
            const option =
              item.durations.find((row) => row.months === activeMonth) ??
              item.durations[0];
            const previewPrivileges = item.privileges.slice(0, 4);
            const remainingPrivileges = Math.max(
              0,
              item.privileges.length - previewPrivileges.length
            );

            return (
              <article
                key={item.id}
                style={{
                  backgroundColor: '#202427',
                  border: `1px solid ${owned ? '#52652d' : '#2c3133'}`,
                  borderRadius: 18,
                  padding: 18,
                  display: 'grid',
                  gap: 14,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <span
                    className="qa-chip"
                    data-active={owned ? 'true' : undefined}
                    style={{ fontSize: 11, minHeight: 28, padding: '4px 10px' }}
                  >
                    {owned ? 'ĐANG SỞ HỮU' : 'QA-GYM'}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 700, color: C.muted }}>
                    {item.tier}
                  </span>
                </div>

                <div>
                  <h2 className="qa-h2" style={{ fontSize: 20, marginBottom: 6 }}>
                    {item.name}
                  </h2>
                  <p className="qa-muted" style={{ margin: 0 }}>
                    {item.description}
                  </p>
                </div>

                <div
                  style={{
                    backgroundColor: C.surfaceLowest,
                    borderRadius: 14,
                    padding: 14,
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  {option ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                        <strong
                          className="qa-tabular"
                          style={{ fontSize: 24, color: C.lime }}
                        >
                          {formatVND(option.monthlyPrice)}
                        </strong>
                        <span className="qa-muted" style={{ fontSize: 12 }}>
                          /tháng
                        </span>
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                          fontSize: 12,
                        }}
                      >
                        <span className="qa-muted">
                          TỔNG THANH TOÁN:{' '}
                          <strong className="qa-tabular" style={{ color: C.text }}>
                            {formatVND(option.totalPrice)}
                          </strong>
                        </span>
                        <span style={{ color: C.mint, fontWeight: 700 }}>
                          {option.months} THÁNG
                        </span>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                        {option.packagePromotion > 0 ? (
                          <span style={{ fontSize: 11, fontWeight: 700, color: C.lime }}>
                            TIẾT KIỆM {formatVND(option.packagePromotion)}
                          </span>
                        ) : null}
                        {option.bonusMonths > 0 ? (
                          <span style={{ fontSize: 11, fontWeight: 700, color: C.mint }}>
                            + TẶNG {option.bonusMonths} THÁNG
                          </span>
                        ) : null}
                      </div>
                    </>
                  ) : (
                    <span className="qa-muted">
                      Chưa có gói {activeMonth} tháng
                    </span>
                  )}
                </div>

                {previewPrivileges.length > 0 ? (
                  <ul
                    style={{
                      margin: 0,
                      padding: 0,
                      listStyle: 'none',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    {previewPrivileges.map((priv) => {
                      const accent =
                        priv.accent === 'cyan'
                          ? C.cyan
                          : priv.accent === 'mint'
                            ? C.mint
                            : C.lime;
                      return (
                        <li
                          key={priv.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: 13,
                            color: C.text,
                          }}
                        >
                          <AppIcon name={priv.icon} size={16} color={accent} />
                          <span>{priv.title}</span>
                        </li>
                      );
                    })}
                    {remainingPrivileges > 0 ? (
                      <li style={{ color: C.muted, fontSize: 12, fontWeight: 600 }}>
                        + {remainingPrivileges} quyền lợi khác
                      </li>
                    ) : null}
                  </ul>
                ) : null}

                <button
                  type="button"
                  className={owned ? 'qa-btn-secondary' : 'qa-btn-primary'}
                  disabled={!owned && item.availability !== 'active'}
                  onClick={() => openPackage(item, owned)}
                >
                  {owned
                    ? 'XEM GÓI ĐANG DÙNG ↗'
                    : item.availability !== 'active'
                      ? 'CHƯA MỞ BÁN'
                      : 'XEM CHI TIẾT GÓI ↗'}
                </button>
              </article>
            );
          })}
        </div>
      )}

      {comparePackages.length > 0 ? (
        <section
          aria-label="Bảng So Sánh Quyền Lợi Nhanh"
          className="qa-lazy-section"
          style={{
            marginTop: 24,
            padding: 16,
            borderRadius: 16,
            backgroundColor: '#1c2022',
            border: '1px solid #2c3133',
          }}
        >
          <div className="qa-kicker" style={{ marginBottom: 6 }}>
            MINH BẠCH &amp; RÕ RÀNG
          </div>
          <h2 className="qa-h2" style={{ marginBottom: 14 }}>
            Bảng So Sánh Quyền Lợi Nhanh
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 12,
                textAlign: 'left',
              }}
            >
              <thead>
                <tr style={{ borderBottom: '1px solid #2c3133' }}>
                  <th scope="col" style={{ padding: '10px 8px', color: C.muted }}>
                    Đặc quyền
                  </th>
                  {comparePackages.map((pkg) => (
                    <th key={pkg.id} scope="col" style={{ padding: '10px 8px', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() =>
                          openPackage(pkg, ownedPackageIds.includes(pkg.apiId))
                        }
                        style={{
                          background: 'transparent',
                          border: 0,
                          color: C.lime,
                          fontWeight: 800,
                          fontSize: 11,
                        }}
                      >
                        {pkg.tier}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {comparisonRows.map((row) => (
                  <tr key={row.label} style={{ borderBottom: '1px solid #24292b' }}>
                    <th scope="row" style={{ padding: '10px 8px', fontWeight: 600, color: C.text }}>
                      {row.label}
                    </th>
                    {comparePackages.map((pkg) => {
                      let value = '—';
                      if (!row.code) {
                        value = pkg.accessHours
                          ? `${pkg.accessHours.from}–${pkg.accessHours.to}`
                          : '24/7';
                      } else if (pkg.privileges.some((p) => p.code === row.code)) {
                        value = '✓';
                      }
                      return (
                        <td
                          key={pkg.id}
                          style={{
                            padding: '10px 8px',
                            textAlign: 'center',
                            color: value === '✓' ? C.mint : C.muted,
                            fontWeight: value === '✓' ? 800 : 500,
                          }}
                        >
                          {value}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
