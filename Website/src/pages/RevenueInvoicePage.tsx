import { useEffect, useMemo, useRef, useState } from 'react'
import { PageTop } from '../components/CommerceUi'
import { Pagination } from '../components/MemberUi'
import { money } from '../data/admin-utils'
import { confirmPackagePayment, confirmShopPayment, getPayments, type Payment } from '../services/admin-finance'

const PAGE_SIZE = 10

const statuses = ['', 'PENDING', 'SUCCESS', 'FAILED', 'CANCELLED'],
  methods = ['', 'TIEN_MAT', 'CHUYEN_KHOAN', 'THE']
const methodLabels: Record<string, string> = { TIEN_MAT: 'Tiền mặt', CHUYEN_KHOAN: 'Chuyển khoản', THE: 'Thẻ' }
const statusLabels: Record<string, string> = { PENDING: 'Chờ thanh toán', SUCCESS: 'Thành công', FAILED: 'Thất bại', CANCELLED: 'Đã hủy' }
const typeLabels: Record<string, string> = { SHOP: 'Đơn hàng', PACKAGE: 'Gói tập', PT: 'Thuê PT', OTHER: 'Khác' }
export default function RevenueInvoicePage() {
  const [confirming, setConfirming] = useState(false)
  const [paymentError, setPaymentError] = useState('')
  const [paymentNotice, setPaymentNotice] = useState('')
  const paymentBusy = useRef(false)
  async function confirmReceived() {
    if (!selected || !canConfirm || paymentBusy.current) return
    const payment = selected
    const reference = payment.Loai === 'PACKAGE' ? `đăng ký gói tập #${payment.DangKyID}` : `đơn hàng #${payment.DonHangID}`
    if (!window.confirm(`Bạn đã nhận đủ ${money(Number(payment.SoTien))} cho ${reference}? Chỉ xác nhận sau khi kiểm tra tiền thực nhận.`)) return
    paymentBusy.current = true
    setConfirming(true)
    setPaymentError('')
    setPaymentNotice('')
    try {
      if (payment.Loai === 'PACKAGE') {
        const result = await confirmPackagePayment(payment.ThanhToanID)
        setPaymentNotice(result.message)
      } else {
        await confirmShopPayment(payment.DonHangID!)
        setPaymentNotice('Đã xác nhận nhận tiền đơn hàng.')
      }
      setItems(current => current.map(row => row.ThanhToanID === payment.ThanhToanID ? { ...row, TrangThai: 'SUCCESS' } : row))
      setSelected(current => current?.ThanhToanID === payment.ThanhToanID ? { ...current, TrangThai: 'SUCCESS' } : current)
      try {
        const rows = await getPayments()
        setItems(rows)
        setSelected(current => rows.find(row => row.ThanhToanID === current?.ThanhToanID))
      } catch {
        setPaymentError('Thanh toán đã được xác nhận nhưng chưa tải lại được biên nhận. Vui lòng tải lại trang để cập nhật dữ liệu.')
      }
    } catch (e) {
      setPaymentError(e instanceof Error ? e.message : 'Không xác nhận được thu tiền. Tải lại danh sách để kiểm tra trước khi thử lại.')
    } finally { paymentBusy.current = false; setConfirming(false) }
  }
  const [items, setItems] = useState<Payment[]>([]),
    [selected, setSelected] = useState<Payment>(),
    [search, setSearch] = useState(''),
    [status, setStatus] = useState(''),
    [method, setMethod] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [page, setPage] = useState(1),
    [loading, setLoading] = useState(true),
    [version, setVersion] = useState(0),
    [error, setError] = useState('')
  const canConfirm = selected?.TrangThai === 'PENDING' && (
    (selected.Loai === 'SHOP' && !!selected.DonHangID) ||
    (selected.Loai === 'PACKAGE' && !!selected.DangKyID)
  )
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    void Promise.resolve().then(async () => {
      setLoading(true)
      setError('')
      try {
        const rows = await getPayments(controller.signal)
        if (!active) return
        setItems(rows)
        setSelected((current) =>
          current ? rows.find((r) => r.ThanhToanID === current.ThanhToanID) || rows[0] : rows[0]
        )
      } catch (e) {
        if (active && !controller.signal.aborted) {
          setError(e instanceof Error ? e.message : 'Không thể tải dữ liệu thanh toán.')
        }
      } finally {
        if (active) setLoading(false)
      }
    })
    return () => {
      active = false
      controller.abort()
    }
  }, [version])
  const shown = useMemo(
    () =>
      items.filter(
        (x) =>
          (!status || x.TrangThai === status) &&
          (!method || x.PhuongThucThanhToan === method) &&
          (!from || x.NgayThanhToan.slice(0, 10) >= from) &&
          (!to || x.NgayThanhToan.slice(0, 10) <= to) &&
          `${x.ThanhToanID} ${x.HoaDonID || ''} ${x.HoiVien} ${x.NoiDung || ''}`
            .toLowerCase()
            .includes(search.toLowerCase())
      ),
    [items, status, method, from, to, search]
  )
  const totalPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const paginatedRows = useMemo(
    () => shown.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [shown, currentPage]
  )
  return (
    <div className="admin-page commerce-page finance-admin-page">
      <PageTop
        trail="TÀI CHÍNH › THANH TOÁN & HÓA ĐƠN / BIÊN NHẬN"
        title="THANH TOÁN & HÓA ĐƠN / BIÊN NHẬN"
        actions={null}
        metrics={[
          [
            'DOANH THU ĐÃ THU',
            money(
              items
                .filter((x) => x.TrangThai === 'SUCCESS')
                .reduce((s, x) => s + Number(x.SoTien), 0)
            ),
            'Chỉ giao dịch SUCCESS',
          ],
          [
            'THÀNH CÔNG',
            String(items.filter((x) => x.TrangThai === 'SUCCESS').length),
            'Giao dịch',
          ],
          [
            'ĐANG CHỜ',
            String(items.filter((x) => x.TrangThai === 'PENDING').length),
            'Không tính doanh thu',
          ],
          [
            'BIÊN NHẬN',
            String(items.filter((x) => x.HoaDonID).length),
            'Hóa đơn trong hệ thống',
          ],
        ]}
      />
      <div className="commerce-filters finance-filters">
        <div className="commerce-fields">
          <input
            placeholder="Mã giao dịch, hóa đơn, hội viên, nội dung"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
          />
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value)
              setPage(1)
            }}
          >
            {statuses.map((x) => (
              <option key={x} value={x}>
                {x ? statusLabels[x] || x : 'Tất cả trạng thái'}
              </option>
            ))}
          </select>
          <select
            value={method}
            onChange={(e) => {
              setMethod(e.target.value)
              setPage(1)
            }}
          >
            {methods.map((x) => (
              <option key={x} value={x}>
                {x ? methodLabels[x] || x : 'Tất cả phương thức'}
              </option>
            ))}
          </select>
          <label>
            Từ ngày
            <input
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value)
                setPage(1)
              }}
            />
          </label>
          <label>
            Đến ngày
            <input
              type="date"
              value={to}
              onChange={(e) => {
                setTo(e.target.value)
                setPage(1)
              }}
            />
          </label>
        </div>
      </div>
      {loading && <p className="empty" role="status">Đang tải dữ liệu thanh toán…</p>}
      {error && (
        <div className="empty" role="alert">
          {error}{' '}
          <button type="button" onClick={() => setVersion((v) => v + 1)}>
            Thử lại
          </button>
        </div>
      )}
      <div className="commerce-split finance-split">
        <section className="commerce-card">
          <header className="panel-heading">
            <div>
              <span>GIAO DỊCH</span>
              <h2>Danh sách thanh toán</h2>
            </div>
            <b>{shown.length} bản ghi</b>
          </header>
          <div className="commerce-table-wrap">
            <table className="commerce-table finance-table">
              <colgroup>
                {[13, 18, 29, 13, 14, 13].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}
              </colgroup>
              <thead>
                <tr>
                  <th>MÃ / NGÀY</th>
                  <th>HỘI VIÊN</th>
                  <th>NỘI DUNG / LOẠI</th>
                  <th className="numeric">SỐ TIỀN</th>
                  <th>PHƯƠNG THỨC</th>
                  <th>TRẠNG THÁI</th>
                </tr>
              </thead>
              <tbody>
                {paginatedRows.map((x) => (
                  <tr
                    key={x.ThanhToanID}
                    className={
                      selected?.ThanhToanID === x.ThanhToanID ? 'selected' : ''
                    }
                    onClick={() => { if (!confirming) { setSelected(x); setPaymentError(''); setPaymentNotice('') } }}
                    tabIndex={0}
                    aria-label={`Xem thanh toán TT-${x.ThanhToanID} của ${x.HoiVien}`}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        if (!confirming) { setSelected(x); setPaymentError(''); setPaymentNotice('') }
                      }
                    }}
                  >
                    <td>
                      <b className="transaction-id">TT-{x.ThanhToanID}</b>
                      <small>
                        <span>{new Date(x.NgayThanhToan).toLocaleDateString('vi-VN')}</span>
                        <span className="finance-time">{new Date(x.NgayThanhToan).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</span>
                      </small>
                    </td>
                    <td>
                      <b>{x.HoiVien}</b>
                      <small>HV-{x.HoiVienID}</small>
                    </td>
                    <td>
                      <span className="finance-note" title={x.NoiDung || undefined}>{x.NoiDung || '—'}</span>
                      <small>{typeLabels[x.Loai] || x.Loai}</small>
                    </td>
                    <td className="numeric amount-cell">
                      {money(Number(x.SoTien))}
                    </td>
                    <td>
                      <span className="method-chip">
                        {methodLabels[x.PhuongThucThanhToan] || x.PhuongThucThanhToan}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`status-badge status-${x.TrangThai.toLowerCase()}`}
                      >
                        {statusLabels[x.TrangThai] || x.TrangThai}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!shown.length && (
              <p className="empty">Không có giao dịch phù hợp.</p>
            )}
          </div>
          <Pagination
            page={currentPage}
            total={shown.length}
            size={PAGE_SIZE}
            onChange={setPage}
          />
        </section>
        <aside className="commerce-card commerce-detail payment-detail">
          <header className="panel-heading">
            <div>
              <span>THÔNG TIN</span>
              <h2>Chi tiết thanh toán</h2>
            </div>
          </header>
          {selected ? (
            <>
              <div className="payment-identity">
                <h3>TT-{selected.ThanhToanID}</h3>
                <span
                  className={`status-badge status-${selected.TrangThai.toLowerCase()}`}
                >
                  {statusLabels[selected.TrangThai] || selected.TrangThai}
                </span>
              </div>
              <strong className="detail-amount">
                {money(Number(selected.SoTien))}
              </strong>
              <dl>
                {[
                  ['Hội viên', selected.HoiVien],
                  ['Nội dung', selected.NoiDung || '—'],
                  ['Loại', typeLabels[selected.Loai] || selected.Loai],
                  ['Phương thức', methodLabels[selected.PhuongThucThanhToan] || selected.PhuongThucThanhToan],
                  [
                    'Ngày thanh toán',
                    new Date(selected.NgayThanhToan).toLocaleString('vi-VN'),
                  ],
                  [
                    'HoaDonID',
                    selected.HoaDonID ? `#${selected.HoaDonID}` : 'Chưa có',
                  ],
                ].map(([a, b]) => (
                  <div key={a}>
                    <dt>{a}</dt>
                    <dd className={a === 'HoaDonID' ? 'invoice-id' : ''}>
                      {b}
                    </dd>
                  </div>
                ))}
              </dl>
              {canConfirm && (
                <button className="payment-confirm-button" disabled={confirming} aria-busy={confirming} onClick={() => void confirmReceived()}>
                  <span aria-hidden="true">{confirming ? '…' : '✓'}</span>
                  {confirming ? 'Đang xác nhận…' : 'Xác nhận đã nhận tiền'}
                </button>
              )}
              {paymentNotice && <p className="payment-feedback payment-feedback-success" role="status">{paymentNotice}</p>}
              {paymentError && <p role="alert" className="payment-feedback payment-feedback-error">{paymentError}</p>}
              <p>
                Hệ thống chưa có dữ liệu VAT, MST, XML hoặc chữ ký số. Không hỗ
                trợ hoàn tiền từ trang này.
              </p>
            </>
          ) : (
            <p>Chưa có dữ liệu.</p>
          )}
        </aside>
      </div>
    </div>
  )
}
