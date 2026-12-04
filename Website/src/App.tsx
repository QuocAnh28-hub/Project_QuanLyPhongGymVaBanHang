import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import {
  canAccessPage,
  clearSession,
  defaultPageForRole,
  logout,
  restoreSession,
  type AdminSession,
} from './services/auth'
import Header from './components/Header'
import Navigation from './components/Navigation'
import Login from './pages/Login'
import type { Member } from './services/members'
import './App.css'

const MemberList = lazy(() => import('./pages/MemberList'))
const MemberDetail = lazy(() => import('./pages/MemberDetail'))
const ActivityHistory = lazy(() => import('./pages/ActivityHistory'))
const Promotions = lazy(() => import('./pages/Promotions'))
const Reports = lazy(() => import('./pages/Reports'))
const Employees = lazy(() => import('./pages/Employees'))
const PackagesPage = lazy(() => import('./pages/PackagesPage'))
const RegistrationsPage = lazy(() => import('./pages/RegistrationsPage'))
const EquipmentPage = lazy(() => import('./pages/EquipmentPage'))
const CheckInLivePage = lazy(() => import('./pages/CheckInLivePage'))
const CheckInHistoryPage = lazy(() => import('./pages/CheckInHistoryPage'))
const CheckInQrPage = lazy(() => import('./pages/CheckInQrPage'))
const TrainerPages = lazy(() => import('./pages/TrainerPages'))
const CatalogPage = lazy(() => import('./pages/CatalogPage'))
const ShopOrdersPage = lazy(() => import('./pages/ShopOrdersPage'))
const WarehousePages = lazy(() => import('./pages/WarehousePages'))
const RevenueInvoicePage = lazy(() => import('./pages/RevenueInvoicePage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))

function App() {
  const [activePage, setActivePage] = useState('Dashboard')
  const [selectedMember, setSelectedMember] = useState<Member | null>(null)
  const [showActivityHistory, setShowActivityHistory] = useState(false)
  const [moduleTab, setModuleTab] = useState(0)
  const [session, setSession] = useState<AdminSession | null>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  useEffect(() => {
    let active = true
    void restoreSession().then((value) => {
      if (active) {
        setSession(value)
        if (value) setActivePage(defaultPageForRole(value.account.VaiTro))
        setCheckingSession(false)
      }
    })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!session) return
    const timer = window.setTimeout(
      () => {
        clearSession()
        setSession(null)
      },
      Math.max(0, session.expiresAt - Date.now())
    )
    return () => window.clearTimeout(timer)
  }, [session])
  useEffect(() => {
    const expired = () => setSession(null)
    window.addEventListener('qa-admin-session-expired', expired)
    return () => window.removeEventListener('qa-admin-session-expired', expired)
  }, [])

  const moduleViews: Record<string, { tabs: string[]; pages: ReactNode[] }> = {
    'Máy tập': { tabs: [], pages: [<EquipmentPage key="equipment" />] },
    'Gói tập': {
      tabs: ['Danh sách gói tập', 'Quản lý đăng ký'],
      pages: [
        <PackagesPage key="packages" />,
        <RegistrationsPage key="registrations" />,
      ],
    },
    'Check-In': {
      tabs: ['Giám sát', 'Lịch sử', 'Quản lý QR'],
      pages: [
        <CheckInLivePage key="live" />,
        <CheckInHistoryPage key="history" />,
        <CheckInQrPage key="qr" />,
      ],
    },
    'Huấn luyện viên': {
      tabs: ['Danh sách HLV', 'Lịch PT', 'Phân ca'],
      pages: [
        <TrainerPages
          key="trainers"
          mode="trainers"
          onOpenRoster={() => setModuleTab(2)}
        />,
        <TrainerPages key="sessions" mode="bookings" />,
        <TrainerPages key="roster" mode="roster" />,
      ],
    },
    'Sản phẩm': { tabs: [], pages: [<CatalogPage key="products" products />] },
    'Danh mục': {
      tabs: [],
      pages: [<CatalogPage key="categories" products={false} />],
    },
    'Đơn hàng': { tabs: [], pages: [<ShopOrdersPage key="orders" />] },
    'Kho hàng': {
      tabs: ['Nhập kho', 'Tồn kho'],
      pages: [
        <WarehousePages key="inbound" mode="inbound" />,
        <WarehousePages key="inventory" mode="inventory" />,
      ],
    },
    'Hóa đơn': { tabs: [], pages: [<RevenueInvoicePage key="vat" />] },
  }

  if (checkingSession)
    return (
      <main className="admin-session-loading" role="status">
        Đang kiểm tra phiên đăng nhập…
      </main>
    )
  if (!session)
    return (
      <Login
        onLogin={(value) => {
          setActivePage(defaultPageForRole(value.account.VaiTro))
          setModuleTab(0)
          setSelectedMember(null)
          setShowActivityHistory(false)
          setSession(value)
        }}
      />
    )

  const currentPage = canAccessPage(session.account.VaiTro, activePage)
    ? activePage
    : defaultPageForRole(session.account.VaiTro)
  const currentModule = moduleViews[currentPage]

  return (
    <main className="app-shell">
      <Navigation
        role={session.account.VaiTro}
        activeItem={currentPage}
        onNavigate={(item) => {
          if (!canAccessPage(session.account.VaiTro, item)) return
          setActivePage(item)
          setModuleTab(0)
          setSelectedMember(null)
          setShowActivityHistory(false)
        }}
        onLogout={() => {
          void logout(session.token)
          setSession(null)
        }}
      />
      <section className="workspace">
        <Header account={session.account} />
        <Suspense fallback={<p className="empty" role="status">Đang tải màn hình…</p>}>
          {currentPage === 'Nhân viên' ? (
            <Employees />
          ) : currentPage === 'Báo cáo thống kê' ? (
            <Reports />
          ) : currentPage === 'Khuyến mãi' ? (
            <Promotions />
          ) : currentPage === 'Hội viên' ? (
            selectedMember ? (
              showActivityHistory ? (
                <ActivityHistory
                  member={selectedMember}
                  onBack={() => setShowActivityHistory(false)}
                />
              ) : (
                <MemberDetail
                  member={selectedMember}
                  onBack={() => setSelectedMember(null)}
                  onActivityHistory={() => setShowActivityHistory(true)}
                />
              )
            ) : (
              <MemberList onSelectMember={setSelectedMember} />
            )
          ) : currentModule ? (
            <div className="module-content">
              {currentModule.tabs.length > 0 && (
                <nav className="module-tabs" aria-label={`Trang ${currentPage}`}>
                  {currentModule.tabs.map((label, index) => (
                    <button
                      key={label}
                      type="button"
                      className={moduleTab === index ? 'active' : ''}
                      onClick={() => setModuleTab(index)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>
              )}
              {currentModule.pages[moduleTab]}
            </div>
          ) : (
            <DashboardPage
              onNavigate={(page, tab = 0) => {
                if (!canAccessPage(session.account.VaiTro, page)) return
                setActivePage(page)
                setModuleTab(tab)
                setSelectedMember(null)
                setShowActivityHistory(false)
              }}
            />
          )}
        </Suspense>
      </section>
    </main>
  )
}

export default App
