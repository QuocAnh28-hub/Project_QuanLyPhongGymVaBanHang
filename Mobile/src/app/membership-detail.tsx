import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/context/AuthContext';
import { getCheckInHistory, type ApiCheckInRecord } from '@/lib/check-in-api';
import { isCompleted } from '@/lib/check-in-summary';
import {
  getOwnedMemberships,
  type CurrentMembership,
} from '@/lib/membership-api';
import {
  getActivePackageDetail,
  packageFromApiDetail,
} from '@/lib/package-api';
import type { GymPackage } from '@/lib/packages';
import { formatVND, parseLocalDate, startOfDay } from '@/lib/package-logic';
import { backendPaymentMethodNames } from '@/lib/payment-api';

const C = {
  bg: '#111316',
  card: '#1e2023',
  high: '#282a2d',
  text: '#e2e2e6',
  muted: '#aeb59e',
  lime: '#c3f400',
  mint: '#4edea3',
  ink: '#161e00',
};
const daysBetween = (from: Date, to: Date) =>
  Math.max(0, Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86400000));

export default function MembershipDetailScreen() {
  const { user } = useAuth();
  const [membership, setMembership] = useState<CurrentMembership | null>();
  const [upcoming, setUpcoming] = useState<CurrentMembership[]>([]);
  const [gymPackage, setGymPackage] = useState<GymPackage | null>(null);
  const [records, setRecords] = useState<ApiCheckInRecord[]>([]);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const loadMembership = useCallback(() => {
    let mounted = true;
    const accountId = user?.accountId;
    if (!accountId) {
      setMembership(null);
      setUpcoming([]);
      setGymPackage(null);
      setRecords([]);
      setError('');
      setRefreshing(false);
      return () => {
        mounted = false;
      };
    }
    setError('');
    Promise.all([
      getOwnedMemberships(accountId),
      getCheckInHistory(accountId).catch(() => []),
    ])
      .then(async ([owned, history]) => {
        const current = owned.current;
        const packageDetail = current
          ? await getActivePackageDetail(current.GoiTapID)
              .then(packageFromApiDetail)
              .catch(() => null)
          : null;
        if (mounted) {
          setMembership(current);
          setUpcoming(owned.upcoming);
          setGymPackage(packageDetail);
          setRecords(history);
          setError('');
        }
      })
      .catch((loadError) => {
        if (mounted) {
          setMembership(null);
          setUpcoming([]);
          setGymPackage(null);
          setRecords([]);
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Không thể tải thông tin thẻ tập.'
          );
        }
      })
      .finally(() => {
        if (mounted) setRefreshing(false);
      });
    return () => {
      mounted = false;
    };
  }, [user]);

  useFocusEffect(loadMembership);
  const data = useMemo(() => {
    if (!membership) return null;
    const start = parseLocalDate(membership.NgayBatDau);
    const end = parseLocalDate(membership.NgayKetThuc);
    const today = startOfDay(new Date());
    const total = start && end ? Math.max(1, daysBetween(start, end) + 1) : 1;
    const elapsed = start ? Math.max(0, daysBetween(start, today)) : 0;
    const remaining =
      end && end.getTime() >= today.getTime() ? daysBetween(today, end) + 1 : 0;
    return {
      remaining,
      progress: Math.min(100, Math.round((elapsed / total) * 100)),
      package: gymPackage,
    };
  }, [gymPackage, membership]);
  const completedSessions = useMemo(
    () => records.filter(isCompleted).length,
    [records]
  );
  const back = () =>
    router.canGoBack() ? router.back() : router.replace('/(tabs)/profile');
  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.top}>
        <View style={s.brand}>
          <Ionicons name="flash" color={C.lime} size={19} />
          <Text style={s.brandText}>WORKOUT PACKAGES</Text>
        </View>
        <Ionicons name="person-circle-outline" color={C.text} size={28} />
      </View>
      <ScrollView
        contentContainerStyle={s.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={C.lime}
            onRefresh={() => {
              setRefreshing(true);
              loadMembership();
            }}
          />
        }
      >
        <View style={s.heading}>
          <Pressable
            style={s.icon}
            onPress={back}
            accessibilityLabel="Quay lại Cá nhân"
          >
            <Ionicons name="arrow-back" color={C.text} size={21} />
          </Pressable>
          <View style={s.headingCopy}>
            <Text style={s.kicker}>QA-GYM ELITE ACCESS</Text>
            <Text style={s.title}>GÓI TẬP CỦA TÔI</Text>
          </View>
        </View>
        {membership === undefined ? (
          <View style={{ padding: 30, alignItems: 'center', gap: 10 }}>
            <ActivityIndicator color={C.lime} />
            <Text style={s.muted}>Đang tải gói tập...</Text>
          </View>
        ) : error ? (
          <View style={s.empty}>
            <Ionicons name="alert-circle-outline" color="#ffb4ab" size={38} />
            <Text style={s.cardTitle}>Không tải được thông tin thẻ</Text>
            <Text style={s.muted}>{error}</Text>
            <Pressable
              style={s.primary}
              onPress={() => {
                setMembership(undefined);
                loadMembership();
              }}
            >
              <Text style={s.primaryText}>THỬ LẠI</Text>
            </Pressable>
          </View>
        ) : !membership || !data ? (
          <View style={s.empty}>
            <Ionicons name="diamond-outline" color={C.lime} size={38} />
            <Text style={s.cardTitle}>Bạn chưa có gói tập đang hoạt động</Text>
            <Text style={s.muted}>
              Gói chờ thanh toán không được hiển thị như thẻ đang dùng.
            </Text>
            <Pressable
              style={s.primary}
              onPress={() => router.replace('/(tabs)/packages')}
            >
              <Text style={s.primaryText}>KHÁM PHÁ GÓI TẬP</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={s.memberCard}>
              <View style={s.packageHead}>
                <View style={s.diamond}>
                  <Ionicons name="diamond-outline" color={C.lime} size={27} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.packageName}>
                    {membership.TenGoi.toUpperCase()}
                  </Text>
                  <Text style={s.label}>
                    {data.package?.tier ?? 'QA-GYM MEMBERSHIP'}
                  </Text>
                </View>
                <Text style={s.active}>
                  ●{' '}
                  {membership.TinhTrangSuDung !== 'UPCOMING'
                    ? 'ĐANG HOẠT ĐỘNG'
                    : 'CHỜ KÍCH HOẠT'}
                </Text>
              </View>
              <Text style={s.label}>HỘI VIÊN SỞ HỮU</Text>
              <View style={s.owner}>
                <Text style={s.ownerName}>{user?.name.toUpperCase()}</Text>
                <Text style={s.cardCode}>
                  MÃ THẺ{`\n`}
                  QA-{membership.DangKyID}
                </Text>
              </View>
              <View style={s.remaining}>
                <Text style={s.remainingText}>
                  ◉{' '}
                  {membership.TinhTrangSuDung !== 'UPCOMING'
                    ? `Còn lại ${data.remaining} ngày`
                    : `Bắt đầu sau ${daysBetween(new Date(), parseLocalDate(membership.NgayBatDau) ?? new Date())} ngày`}
                </Text>
                <Text style={s.muted}>
                  Hết hạn:{' '}
                  {new Date(
                    `${membership.NgayKetThuc}T00:00:00`
                  ).toLocaleDateString('vi-VN')}
                </Text>
              </View>
              <View style={s.track}>
                <View style={[s.progress, { width: `${data.progress}%` }]} />
              </View>
              <View style={s.details}>
                <DetailRow
                  label="Mã đăng ký"
                  value={String(membership.DangKyID)}
                />
                <DetailRow
                  label="Mã thanh toán"
                  value={String(membership.ThanhToanID)}
                />
                <DetailRow
                  label="Thời hạn"
                  value={`${membership.SoThang} tháng`}
                />
                <DetailRow
                  label="Tháng tặng"
                  value={`${membership.ThangTang} tháng`}
                />
                <DetailRow
                  label="Ngày bắt đầu"
                  value={new Date(
                    `${membership.NgayBatDau}T00:00:00`
                  ).toLocaleDateString('vi-VN')}
                />
                <DetailRow
                  label="Ngày hết hạn"
                  value={new Date(
                    `${membership.NgayKetThuc}T00:00:00`
                  ).toLocaleDateString('vi-VN')}
                />
                <DetailRow
                  label="Đã thanh toán"
                  value={formatVND(Number(membership.SoTien))}
                />
                <DetailRow
                  label="Phương thức"
                  value={
                    backendPaymentMethodNames[membership.PhuongThucThanhToan]
                  }
                />
              </View>
              <View style={s.actions}>
                <Pressable
                  style={s.qrButton}
                  onPress={() => router.push('/check-in-pass')}
                >
                  <Ionicons name="qr-code-outline" color={C.ink} size={18} />
                  <Text style={s.primaryText}>MÃ CHECK-IN QR</Text>
                </Pressable>
                <Pressable
                  style={s.renew}
                  onPress={() =>
                    router.push({
                      pathname: '/package-detail',
                      params: {
                        id: String(membership.GoiTapID),
                        renewal: String(membership.DangKyID),
                      },
                    })
                  }
                >
                  <Ionicons name="refresh-outline" color={C.text} size={18} />
                  <Text style={s.renewText}>GIA HẠN GÓI</Text>
                </Pressable>
              </View>
            </View>
            <View style={s.sectionHead}>
              <Text style={s.section}>THỐNG KÊ SỬ DỤNG GÓI</Text>
              <Text style={s.mint}>Dữ liệu hiện tại</Text>
            </View>
            <View style={s.stats}>
              <Stat
                label="TỔNG BUỔI"
                value={String(completedSessions)}
                detail="Đã check-in hoàn tất"
              />
              <Stat label="CÙNG PT" value="0" detail="Chưa có dữ liệu PT" />
              <Stat
                label="DẪN BẠN"
                value={
                  data.package?.privileges.some(
                    (item) => item.code === 'GUEST_PASS' || item.id === 'companion'
                  )
                    ? '1'
                    : '0'
                }
                detail="Quyền guest pass"
              />
            </View>
            <View style={s.sectionHead}>
              <Text style={s.section}>ĐẶC QUYỀN GÓI</Text>
              <Text style={s.limePill}>
                {data.package?.privileges.length ?? 0} QUYỀN LỢI
              </Text>
            </View>
            <View style={s.privileges}>
              {data.package?.privileges.length ? (
                data.package.privileges.map((item) => (
                  <View style={s.privilege} key={item.id}>
                    <View style={s.check}>
                      <Ionicons name="checkmark" color={C.lime} size={15} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.privilegeTitle}>{item.title}</Text>
                      <Text style={s.muted}>{item.description}</Text>
                    </View>
                  </View>
                ))
              ) : (
                <Text style={s.muted}>
                  Chưa có dữ liệu quyền lợi cho gói này.
                </Text>
              )}
            </View>
            <Text style={s.section}>HỢP ĐỒNG & BẢO LƯU</Text>
            <View style={s.policy}>
              <Ionicons name="document-text-outline" color={C.text} size={22} />
              <View style={{ flex: 1 }}>
                <Text style={s.privilegeTitle}>Hợp đồng điện tử</Text>
                <Text style={s.muted}>Chưa có tệp hợp đồng PDF</Text>
              </View>
              <View style={s.disabledButton}>
                <Text style={s.disabledText}>TẢI PDF</Text>
              </View>
            </View>
            <View style={s.policy}>
              <Ionicons name="snow-outline" color={C.mint} size={22} />
              <View style={{ flex: 1 }}>
                <Text style={s.privilegeTitle}>Đóng băng / Bảo lưu thẻ</Text>
                <Text style={s.muted}>
                  Chưa kết nối quy trình yêu cầu bảo lưu
                </Text>
              </View>
              <View style={s.disabledButton}>
                <Text style={s.disabledText}>YÊU CẦU</Text>
              </View>
            </View>
          </>
        )}
        {upcoming.length ? (
          <>
            <Text style={s.section}>GÓI ĐÃ MUA - CHỜ KÍCH HOẠT</Text>
            {upcoming.map((item, index) => (
              <View style={s.memberCard} key={item.DangKyID}>
                <View style={s.packageHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.packageName}>{item.TenGoi.toUpperCase()}</Text>
                    <Text style={s.label}>Gói tiếp theo #{index + 1}</Text>
                  </View>
                  <Text style={s.active}>CHỜ KÍCH HOẠT</Text>
                </View>
                <DetailRow label="Ngày bắt đầu" value={new Date(`${item.NgayBatDau}T00:00:00`).toLocaleDateString('vi-VN')} />
                <DetailRow label="Ngày hết hạn" value={new Date(`${item.NgayKetThuc}T00:00:00`).toLocaleDateString('vi-VN')} />
                <DetailRow label="Thời hạn" value={`${item.SoThang + item.ThangTang} tháng`} />
                <DetailRow label="Đã thanh toán" value={formatVND(Number(item.SoTien))} />
                <DetailRow label="Phương thức" value={backendPaymentMethodNames[item.PhuongThucThanhToan]} />
                <Text style={s.remainingText}>Còn {daysBetween(new Date(), parseLocalDate(item.NgayBatDau) ?? new Date())} ngày đến khi kích hoạt</Text>
              </View>
            ))}
          </>
        ) : membership !== undefined ? (
          <Text style={s.muted}>Bạn chưa có gói chờ kích hoạt.</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
function Stat({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <View style={s.stat}>
      <Text style={s.label}>{label}</Text>
      <Text style={s.statValue}>{value}</Text>
      <Text style={s.muted}>{detail}</Text>
    </View>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.detailRow}>
      <Text style={s.muted}>{label}</Text>
      <Text style={s.detailValue}>{value}</Text>
    </View>
  );
}
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },
  top: {
    height: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#24272a',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandText: { color: C.text, fontSize: 17, fontWeight: '900' },
  content: {
    width: '100%',
    maxWidth: 540,
    alignSelf: 'center',
    padding: 15,
    gap: 12,
    paddingBottom: 40,
  },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  headingCopy: { flex: 1, alignItems: 'center' },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: C.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kicker: { color: C.lime, fontSize: 10, fontWeight: '900' },
  title: { color: C.text, fontSize: 19, fontWeight: '900' },
  center: { color: C.muted, textAlign: 'center', padding: 30 },
  empty: {
    minHeight: 240,
    backgroundColor: C.card,
    borderRadius: 16,
    padding: 25,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  cardTitle: {
    color: C.text,
    fontSize: 17,
    fontWeight: '900',
    textAlign: 'center',
  },
  muted: { color: C.muted, fontSize: 11, lineHeight: 15 },
  primary: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: C.lime,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: { color: C.ink, fontSize: 11, fontWeight: '900' },
  memberCard: {
    backgroundColor: C.card,
    borderRadius: 17,
    padding: 18,
    gap: 11,
  },
  packageHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  diamond: {
    width: 44,
    height: 44,
    borderRadius: 11,
    backgroundColor: C.high,
    alignItems: 'center',
    justifyContent: 'center',
  },
  packageName: { color: C.text, fontSize: 18, fontWeight: '900' },
  label: { color: C.muted, fontSize: 9, fontWeight: '900' },
  active: {
    color: C.lime,
    backgroundColor: '#303719',
    borderRadius: 13,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 8,
    fontWeight: '900',
  },
  owner: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  ownerName: { color: C.text, fontSize: 21, fontWeight: '900', flex: 1 },
  cardCode: {
    color: C.text,
    fontSize: 9,
    fontWeight: '900',
    textAlign: 'right',
  },
  remaining: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  remainingText: { color: C.text, fontSize: 12, fontWeight: '800' },
  track: {
    height: 5,
    borderRadius: 3,
    backgroundColor: C.high,
    overflow: 'hidden',
  },
  progress: { height: 5, backgroundColor: C.lime },
  details: { gap: 7, marginTop: 4 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  detailValue: {
    color: C.text,
    fontSize: 11,
    fontWeight: '700',
    textAlign: 'right',
  },
  actions: { flexDirection: 'row', gap: 8, marginTop: 8 },
  qrButton: {
    flex: 1,
    minHeight: 45,
    borderRadius: 10,
    backgroundColor: C.lime,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  renew: {
    flex: 1,
    minHeight: 45,
    borderRadius: 10,
    backgroundColor: C.high,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  renewText: { color: C.text, fontSize: 11, fontWeight: '900' },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  section: { color: C.text, fontSize: 10, fontWeight: '900', marginTop: 7 },
  mint: { color: C.mint, fontSize: 9 },
  stats: { flexDirection: 'row', gap: 7 },
  stat: {
    flex: 1,
    minHeight: 100,
    borderRadius: 12,
    backgroundColor: C.card,
    padding: 11,
    justifyContent: 'space-between',
  },
  statValue: { color: C.text, fontSize: 24, fontWeight: '900' },
  limePill: {
    color: C.ink,
    backgroundColor: C.lime,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 8,
    fontWeight: '900',
  },
  privileges: {
    backgroundColor: C.card,
    borderRadius: 15,
    padding: 14,
    gap: 14,
  },
  privilege: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#3c4a12',
    alignItems: 'center',
    justifyContent: 'center',
  },
  privilegeTitle: {
    color: C.text,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  policy: {
    backgroundColor: C.card,
    borderRadius: 12,
    padding: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  disabledButton: {
    backgroundColor: C.high,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    opacity: 0.5,
  },
  disabledText: { color: C.muted, fontSize: 9, fontWeight: '900' },
});
