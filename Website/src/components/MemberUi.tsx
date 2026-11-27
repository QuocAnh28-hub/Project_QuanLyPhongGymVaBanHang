export function DataState({
  loading,
  error,
  retry,
}: {
  loading: boolean
  error: string
  retry: () => void
}) {
  if (loading)
    return (
      <div className="member-data-state" role="status">
        Đang tải dữ liệu hội viên…
      </div>
    )
  if (error)
    return (
      <div className="member-data-state" role="alert">
        <p>{error}</p>
        <button onClick={retry}>Thử lại</button>
      </div>
    )
  return null
}
export function Pagination({
  page,
  total,
  size,
  onChange,
}: {
  page: number
  total: number
  size: number
  onChange: (page: number) => void
}) {
  const pages = Math.max(1, Math.ceil(total / size))
  const current = Math.min(Math.max(1, page), pages)
  return (
    <footer className="member-pagination">
      <span>
        {total ? (current - 1) * size + 1 : 0}–{Math.min(current * size, total)} /{' '}
        {total} kết quả
      </span>
      <div>
        <button
          type="button"
          disabled={current <= 1}
          onClick={() => onChange(current - 1)}
        >
          ← Trước
        </button>
        <span>
          Trang {current} / {pages}
        </span>
        <button
          type="button"
          disabled={current >= pages}
          onClick={() => onChange(current + 1)}
        >
          Sau →
        </button>
      </div>
    </footer>
  )
}
