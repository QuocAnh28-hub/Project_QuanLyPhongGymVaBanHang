import type { AdminSession } from '../services/auth'

export default function Header({
  account,
}: {
  account: AdminSession['account']
}) {
  return (
    <header className="topbar">
      <div className="system-status">
        <i />
        QUẢN TRỊ PHÒNG TẬP
      </div>
      <div className="user">
        <span>
          {account.Email}
          <small>
            {account.VaiTro === 'STAFF' ? 'Nhân viên' : 'Quản trị viên'}
          </small>
        </span>
        <b aria-label="Tài khoản">♙</b>
      </div>
    </header>
  )
}
