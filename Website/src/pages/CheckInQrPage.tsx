import { useEffect, useState } from 'react'
import { MetricCard } from '../components/AdminLayout'
import {
  getQrRecords,
  cleanupExpiredQr,
  issueQr,
  revokeQr,
  searchMembers,
  type IssuedQr,
  type MemberOption,
  type QrRecord,
} from '../services/checkins'
import { formatDate, memberCode, statusLabel } from '../services/members'

export default function CheckInQrPage() {
  const [cleaning, setCleaning] = useState(false)
  const [rows, setRows] = useState<QrRecord[]>([]),
    [members, setMembers] = useState<MemberOption[]>([]),
    [searching, setSearching] = useState(false),
    [selected, setSelected] = useState<MemberOption | null>(null),
    [issued, setIssued] = useState<IssuedQr | null>(null),
    [query, setQuery] = useState(''),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [issueError, setIssueError] = useState(''),
    [toast, setToast] = useState('')
  const notify = (message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2200)
  }
  const load = async () => {
    try {
      setRows(await getQrRecords())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tải QR')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- fetch initializes server state
    void load()
  }, [])
  useEffect(() => {
    const term = query.trim()
    if (!term) return
    let active = true
    const timer = window.setTimeout(() => {
      setSearching(true)
      void searchMembers(term)
        .then((result) => {
          if (active) {
            setMembers(result)
            setIssueError('')
          }
        })
        .catch((e) => {
          if (active) setIssueError(e instanceof Error ? e.message : 'Không thể tìm hội viên')
        })
        .finally(() => {
          if (active) setSearching(false)
        })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [query])
  const issue = async () => {
    if (!selected) return setIssueError('Hãy chọn hội viên')
    try {
      setBusy(true)
      setIssueError('')
      const value = await issueQr(selected.TaiKhoanID)
      setIssued(value)
      await load()
      notify('Đã cấp QR tại quầy')
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Không thể cấp QR'
      setIssueError(msg)
      notify(msg)
    } finally {
      setBusy(false)
    }
  }
  const revoke = async (id: number) => {
    try {
      await revokeQr(id)
      if (issued?.MaQRID === id) setIssued(null)
      await load()
      notify('Đã thu hồi QR')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Không thể thu hồi QR')
    }
  }
  const copy = async (value: string, label = 'token') => {
    await navigator.clipboard.writeText(value)
    notify(`Đã sao chép ${label}`)
  }
  const cleanup = async () => {
    if (cleaning) return
    setCleaning(true)
    try {
      const result = await cleanupExpiredQr()
      if (issued && new Date(issued.expiresAt).getTime() <= Date.now()) setIssued(null)
      await load()
      notify(result.message)
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Không thể dọn QR hết hạn')
    } finally {
      setCleaning(false)
    }
  }
  return (
    <div className="admin-page checkin-page qr-page">
      <div className="security-strip">
        <b>♢ SIGNED QR:</b>
        <span>Backend HMAC SHA-256</span>
        <strong>Single-use</strong>
        <small>Không expose secret</small>
      </div>
      <header className="page-heading">
        <div>
          <p>
            VẬN HÀNH CHÍNH　›　CỔNG CHECK-IN　›　<b>QUẢN LÝ MÃ QR</b>
          </p>
          <h1>QUẢN LÝ QR CHECK-IN</h1>
          <span className="online-badge">● MYSQL · SIGNED TOKEN</span>
        </div>
        <div className="heading-actions">
          <button
            disabled={
              loading ||
              busy ||
              cleaning ||
              !!error ||
              !rows.some((row) => row.TrangThai === 'EXPIRED' || row.TrangThai === 'INACTIVE')
            }
            title="Xóa QR hết hạn và INACTIVE, giữ nguyên lịch sử check-in"
            onClick={() => void cleanup()}
          >
            {cleaning ? 'Đang dọn QR…' : 'Dọn sạch QR'}
          </button>
          <button onClick={() => void load()}>↻ LÀM MỚI</button>
        </div>
      </header>
      <section className="metrics-grid">
        <MetricCard
          label="TỔNG QR"
          value={String(rows.length)}
          note="Dữ liệu MySQL"
        />
        <MetricCard
          label="ACTIVE"
          value={String(rows.filter((x) => x.TrangThai === 'ACTIVE').length)}
          note="Có thể scan"
          tone="mint"
        />
        <MetricCard
          label="EXPIRED"
          value={String(rows.filter((x) => x.TrangThai === 'EXPIRED').length)}
          note="Không thể scan"
        />
        <MetricCard
          label="INACTIVE"
          value={String(rows.filter((x) => x.TrangThai === 'INACTIVE').length)}
          note="Đã dùng hoặc thu hồi"
          tone="error"
        />
      </section>
      <div className="qr-layout">
        <section className="qr-directory">
          <header>
            <h2>☷ DANH SÁCH QR THẬT</h2>
          </header>
          {loading && <div className="empty-state">Đang tải...</div>}
          {error && <div className="empty-state">{error}</div>}
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>ID / TOKEN MASK</th>
                  <th>HỘI VIÊN</th>
                  <th>NGÀY TẠO</th>
                  <th>HẾT HẠN</th>
                  <th>TRẠNG THÁI</th>
                  <th>THAO TÁC</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.MaQRID}>
                    <td>
                      <b>#{x.MaQRID}</b>
                      <small>{x.MaCode}</small>
                    </td>
                    <td>
                      {x.HoTen || '—'}
                      {x.HoiVienID && <small>{memberCode(x.HoiVienID)}</small>}
                    </td>
                    <td>{formatDate(x.NgayTao, true)}</td>
                    <td>{formatDate(x.NgayHetHan || null, true)}</td>
                    <td>
                      <span
                        className={`status ${x.TrangThai === 'ACTIVE' ? 'ok' : 'bad'}`}
                      >
                        {statusLabel(x.TrangThai)}
                      </span>
                    </td>
                    <td>
                      {x.TrangThai === 'ACTIVE' ? (
                        <button
                          className="danger"
                          onClick={() => void revoke(x.MaQRID)}
                        >
                          Thu hồi
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!loading && !error && !rows.length && (
            <div className="empty-state">Chưa có QR.</div>
          )}
        </section>
        <section className="guest-panel">
          <header>
            <h2>Cấp QR tại quầy</h2>
          </header>
          <p>
            Tìm theo tên, số điện thoại hoặc mã hội viên, sau đó chọn người cần cấp QR.
          </p>
          <label className="qr-member-search">
            Tìm hội viên
            <input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setSelected(null)
                setIssueError('')
                if (!e.target.value.trim()) {
                  setMembers([])
                  setSearching(false)
                }
              }}
              placeholder="Nhập tên, SĐT hoặc mã (VD: HV00008, 8)"
            />
          </label>
          <div className="qr-member-results" role="group" aria-label="Kết quả tìm hội viên">
            {searching && <p style={{ margin: 0, fontSize: 12, color: 'var(--qa-muted)' }}>Đang tìm hội viên…</p>}
            {!searching && query.trim() && !members.length && !issueError && (
              <p style={{ margin: 0, fontSize: 12, color: 'var(--qa-muted)' }}>
                Không tìm thấy hội viên phù hợp.
              </p>
            )}
            {members.map((member) => (
              <button
                className={
                  `qr-member-option ${selected?.HoiVienID === member.HoiVienID ? 'primary' : ''}`
                }
                type="button"
                aria-pressed={selected?.HoiVienID === member.HoiVienID}
                onClick={() => {
                  setSelected(member)
                  setIssueError('')
                }}
                key={member.HoiVienID}
              >
                <span className="qr-member-initial" aria-hidden="true">{member.HoTen.charAt(0)}</span>
                <span className="qr-member-identity">
                  <strong>{member.HoTen}</strong>
                  <small>
                    HV{String(member.HoiVienID).padStart(5, '0')} (HV-{member.HoiVienID}) ·{' '}
                    {member.SoDienThoai || 'Chưa có số điện thoại'}
                  </small>
                </span>
                {selected?.HoiVienID === member.HoiVienID && <span className="qr-member-picked">Đã chọn</span>}
              </button>
            ))}
          </div>
          {issueError && (
            <p className="catalog-error" role="alert" style={{ margin: '0 0 12px' }}>
              {issueError}
            </p>
          )}
          <button
            className="primary"
            disabled={!selected || busy}
            onClick={issue}
          >
            {busy ? 'Đang kiểm tra…' : 'Cấp QR cho hội viên'}
          </button>
          {issued && (
            <div className="qr-preview">
              <span>
                ▦<i>QA</i>
              </span>
              <b>
                QR #{issued.MaQRID} · HV{String(issued.HoiVienID).padStart(5, '0')}
              </b>
              <small>
                Mã ngắn: <b>{issued.shortCode}</b> · Hết hạn:{' '}
                {new Date(issued.expiresAt).toLocaleString('vi-VN')}
              </small>
              <textarea readOnly value={issued.token} />
              <div>
                <button onClick={() => void copy(issued.token, 'token')}>
                  Sao chép token
                </button>
                <button
                  className="danger"
                  onClick={() => void revoke(issued.MaQRID)}
                >
                  Thu hồi
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
      {toast && <div className="toast">✓ {toast}</div>}
    </div>
  )
}
