import { useEffect, useMemo, useRef, useState } from 'react'
import FaceCheckInPanel, { type FaceSummary } from '../components/FaceCheckInPanel'
import PersonAvatar from '../components/PersonAvatar'
import { MetricCard } from '../components/AdminLayout'
import {
  checkoutOneGuest,
  getTodayCheckIns,
  getTodayOccupancy,
  type CheckInRow,
} from '../services/checkins'
import { matchesCheckIn } from '../services/checkin-search'
import { formatDate, memberCode, statusLabel } from '../services/members'

function localDateKey() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function CheckInLivePage() {
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const requestVersion = useRef(0)
  const activeDayRef = useRef(localDateKey())
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [rows, setRows] = useState<CheckInRow[]>([]),
    [metrics, setMetrics] = useState({ total: 0, present: 0, checkedOut: 0 }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('')
  const [faceSummary, setFaceSummary] = useState<FaceSummary>({
    mode: 'OFF',
    qrEnabled: true,
    enrolledCount: 0,
    totalActiveMembers: 0,
  })

  const load = async () => {
    const version = ++requestVersion.current
    const todayKey = localDateKey()
    if (todayKey !== activeDayRef.current) {
      activeDayRef.current = todayKey
      setRows([])
      setMetrics({ total: 0, present: 0, checkedOut: 0 })
      setNotice('Đã sang ngày mới: số khách đang trong phòng đã được đặt lại về 0.')
    }
    try {
      const [data, occupancy] = await Promise.all([
        getTodayCheckIns(),
        getTodayOccupancy().catch(() => null),
      ])
      if (version !== requestVersion.current) return
      setRows(data.rows)
      setMetrics(
        occupancy
          ? {
              total: occupancy.total,
              present: occupancy.present,
              checkedOut: occupancy.checkedOut,
            }
          : data.metrics
      )
      setError('')
    } catch (e) {
      if (version !== requestVersion.current) return
      setError(e instanceof Error ? e.message : 'Không thể tải check-in')
    } finally {
      if (version === requestVersion.current) setLoading(false)
    }
  }

  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- fetch initializes server state
    void load()
    const timer = window.setInterval(() => {
      if (!busyRef.current) void load()
    }, 15000)
    return () => window.clearInterval(timer)
  }, [])

  async function decrementOneGuest() {
    if (busyRef.current || metrics.present <= 0) return
    busyRef.current = true
    ++requestVersion.current
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const result = await checkoutOneGuest()
      setMetrics(result.data.metrics)
      setNotice(
        `${result.message} Hiện còn ${result.data.metrics.present} khách đang trong phòng.`
      )
      await load()
    } catch (failure) {
      setActionError(
        failure instanceof Error ? failure.message : 'Không thể trừ số lượng khách.'
      )
      await load()
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const shown = useMemo(
    () => rows.filter((row) => matchesCheckIn(row, search)),
    [rows, search]
  )

  const exportCsv = () => {
    const csv = [
      'HoiVienID,Tên,SĐT,Check-in,Check-out,Trạng thái',
      ...shown.map((x) =>
        [
          x.HoiVienID,
          x.HoTen,
          x.SoDienThoai || '',
          x.ThoiGianCheckIn,
          x.ThoiGianCheckOut || '',
          x.TrangThai,
        ].join(',')
      ),
    ].join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = 'checkin-hom-nay.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="admin-page checkin-page">
      <header className="page-heading">
        <div>
          <p>
            VẬN HÀNH CHÍNH　›　CỔNG CHECK-IN　›　<b>CHECK-IN HÔM NAY</b>
          </p>
          <h1>GIÁM SÁT CHECK-IN HÔM NAY</h1>
          <span className="online-badge">
            ● DỮ LIỆU MYSQL · TỰ ĐỘNG RESET KHI HẾT NGÀY
          </span>
        </div>
        <div className="heading-actions">
          <button disabled={busy} onClick={() => void load()}>
            ↻ LÀM MỚI
          </button>
          <button onClick={exportCsv}>⇩ XUẤT DANH SÁCH</button>
        </div>
      </header>

      {notice && (
        <p className="catalog-notice" role="status">
          {notice}
        </p>
      )}
      {actionError && (
        <p className="catalog-error" role="alert">
          {actionError}
        </p>
      )}

      <section className="metrics-grid">
        <MetricCard
          label="TỔNG LƯỢT CHECK-IN"
          value={String(metrics.total)}
          note="Trong ngày hôm nay"
        />
        <MetricCard
          label="ĐANG TRONG PHÒNG"
          value={String(metrics.present)}
          note="Tự động reset về 0 khi hết ngày"
          tone="mint"
        />
        <MetricCard
          label="ĐÃ RỜI PHÒNG"
          value={String(metrics.checkedOut)}
          note="Lượt khách đã ra trong ngày"
        />
        <MetricCard
          label="PHƯƠNG THỨC CHECK-IN"
          value={faceSummary.mode !== 'OFF' ? 'Mã QR + Camera' : 'Mã QR (Mặc định)'}
          note={
            faceSummary.mode !== 'OFF'
              ? `${faceSummary.enrolledCount}/${faceSummary.totalActiveMembers} khuôn mặt · Camera đang bật`
              : `${faceSummary.enrolledCount}/${faceSummary.totalActiveMembers} khuôn mặt · Camera đang tắt`
          }
          tone="mint"
        />
      </section>

      <FaceCheckInPanel
        onCheckInSuccess={() => void load()}
        onSummaryChange={setFaceSummary}
      />

      <section className="live-section">
        <div className="section-title">
          <div>
            <h2>● CHECK-IN HÔM NAY</h2>
            <small style={{ color: 'var(--qa-muted)', fontSize: 12 }}>
              Khách đang trong phòng: <b style={{ color: 'var(--mint)' }}>{metrics.present}</b>{' '}
              (tự động reset về 0 vào cuối ngày)
            </small>
          </div>
          <div className="chips" style={{ alignItems: 'center' }}>
            <button
              type="button"
              className="primary"
              disabled={busy || metrics.present <= 0}
              onClick={() => void decrementOneGuest()}
              style={{
                background: 'var(--qa-primary)',
                color: 'var(--qa-primary-text)',
                fontWeight: 800,
              }}
            >
              {busy ? 'Đang cập nhật…' : '− 1 Khách ra'}
            </button>
          </div>
        </div>

        <div className="checkin-search">
          <label htmlFor="checkin-member-search">Tìm hội viên check-in hôm nay</label>
          <div className="checkin-search-controls">
            <input
              id="checkin-member-search"
              type="search"
              value={search}
              placeholder="Nhập tên, số điện thoại hoặc mã hội viên (VD: HV-62)…"
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button type="button" onClick={() => setSearch('')}>
                Xóa tìm kiếm
              </button>
            )}
          </div>
          <small role="status">
            {shown.length} lượt phù hợp · Nhấn “− 1 Khách ra” mỗi khi có 1 khách rời phòng tập.
          </small>
        </div>

        {loading && <div className="empty-state">Đang tải...</div>}
        {error && <div className="empty-state">{error}</div>}
        <div className="live-feed">
          {shown.map((x) => (
            <article key={x.CheckInID}>
              <PersonAvatar name={x.HoTen} image={x.AnhDaiDien} />
              <div>
                <h3>
                  {x.HoTen}{' '}
                  <small>
                    {memberCode(x.HoiVienID)} · {x.SoDienThoai || 'Không có SĐT'}
                  </small>
                  {x.PhuongThuc && (
                    <span
                      className={`face-method-badge ${
                        x.PhuongThuc === 'FACE' ? 'face' : 'qr'
                      }`}
                    >
                      {x.PhuongThuc === 'FACE' ? 'Khuôn mặt' : 'Mã QR'}
                    </span>
                  )}
                </h3>
                <p>Vào: {formatDate(x.ThoiGianCheckIn, true)}</p>
              </div>
              <strong>{statusLabel(x.TrangThai)}</strong>
            </article>
          ))}
        </div>
        {!loading && !error && !shown.length && (
          <div className="empty-state">Chưa có lượt check-in phù hợp.</div>
        )}
      </section>
    </div>
  )
}
