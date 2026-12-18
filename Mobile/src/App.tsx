import { Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppTabsLayout, { PwaSystemBars } from '@/components/AppTabsLayout';
import { UiFeedbackProvider } from '@/components/UiFeedback';
import { AuthProvider, useAuth } from '@/context/AuthContext';

const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage'));
const VerifyOtpPage = lazy(() => import('@/pages/VerifyOtpPage'));
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage'));

const HomePage = lazy(() => import('@/pages/HomePage'));
const PackagesPage = lazy(() => import('@/pages/PackagesPage'));
const ProductPage = lazy(() => import('@/pages/ProductPage'));
const PtPage = lazy(() => import('@/pages/PtPage'));
const ProfilePage = lazy(() => import('@/pages/ProfilePage'));

const AiChatPage = lazy(() => import('@/pages/AiChatPage'));
const PackageDetailPage = lazy(() => import('@/pages/PackageDetailPage'));
const PackageEnrollmentPage = lazy(() => import('@/pages/PackageEnrollmentPage'));
const PackageResumePage = lazy(() => import('@/pages/PackageResumePage'));
const PackagePaymentPage = lazy(() => import('@/pages/PackagePaymentPage'));
const CheckInPassPage = lazy(() => import('@/pages/CheckInPassPage'));
const CheckInHistoryPage = lazy(() => import('@/pages/CheckInHistoryPage'));
const MembershipDetailPage = lazy(() => import('@/pages/MembershipDetailPage'));
const ProductDetailPage = lazy(() => import('@/pages/ProductDetailPage'));
const CartPage = lazy(() => import('@/pages/CartPage'));
const CheckoutPage = lazy(() => import('@/pages/CheckoutPage'));
const OrderPaymentPage = lazy(() => import('@/pages/OrderPaymentPage'));
const OrdersPage = lazy(() => import('@/pages/OrdersPage'));
const PtDetailPage = lazy(() => import('@/pages/PtDetailPage'));
const PtBookingPage = lazy(() => import('@/pages/PtBookingPage'));
const PtSchedulePage = lazy(() => import('@/pages/PtSchedulePage'));
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'));
const TransactionHistoryPage = lazy(() => import('@/pages/TransactionHistoryPage'));
const PasswordChangePage = lazy(() => import('@/pages/PasswordChangePage'));

function FullscreenFallback() {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        backgroundColor: 'var(--bg)',
        color: 'var(--muted)',
        fontSize: 14,
      }}
    >
      Đang tải QA-Gym...
    </div>
  );
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) return <FullscreenFallback />;
  if (user) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function Protected({
  children,
  tabs = false,
}: {
  children: ReactNode;
  tabs?: boolean;
}) {
  const { user, ready } = useAuth();
  if (!ready) return <FullscreenFallback />;
  if (!user) return <Navigate to="/login" replace />;
  if (tabs) return <AppTabsLayout>{children}</AppTabsLayout>;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <UiFeedbackProvider>
        <PwaSystemBars />
        <BrowserRouter>
          <Suspense fallback={<FullscreenFallback />}>
            <Routes>
              <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
              <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
              <Route path="/forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
              <Route path="/verify-otp" element={<GuestOnly><VerifyOtpPage /></GuestOnly>} />
              <Route path="/reset-password" element={<GuestOnly><ResetPasswordPage /></GuestOnly>} />

              <Route path="/" element={<Protected tabs><HomePage /></Protected>} />
              <Route path="/packages" element={<Protected tabs><PackagesPage /></Protected>} />
              <Route path="/product" element={<Protected tabs><ProductPage /></Protected>} />
              <Route path="/pt" element={<Protected tabs><PtPage /></Protected>} />
              <Route path="/profile" element={<Protected tabs><ProfilePage /></Protected>} />

              <Route path="/(tabs)" element={<Navigate to="/" replace />} />
              <Route path="/(tabs)/packages" element={<Navigate to="/packages" replace />} />
              <Route path="/(tabs)/product" element={<Navigate to="/product" replace />} />
              <Route path="/(tabs)/pt" element={<Navigate to="/pt" replace />} />
              <Route path="/(tabs)/profile" element={<Navigate to="/profile" replace />} />

              <Route path="/ai-chat" element={<Protected><AiChatPage /></Protected>} />
              <Route path="/package-detail" element={<Protected><PackageDetailPage /></Protected>} />
              <Route path="/package-enrollment" element={<Protected><PackageEnrollmentPage /></Protected>} />
              <Route path="/package-resume" element={<Protected><PackageResumePage /></Protected>} />
              <Route path="/package-payment" element={<Protected><PackagePaymentPage /></Protected>} />
              <Route path="/check-in-pass" element={<Protected><CheckInPassPage /></Protected>} />
              <Route path="/check-in-history" element={<Protected><CheckInHistoryPage /></Protected>} />
              <Route path="/membership-detail" element={<Protected><MembershipDetailPage /></Protected>} />
              <Route path="/product-detail" element={<Protected><ProductDetailPage /></Protected>} />
              <Route path="/cart" element={<Protected><CartPage /></Protected>} />
              <Route path="/checkout" element={<Protected><CheckoutPage /></Protected>} />
              <Route path="/order-payment" element={<Protected><OrderPaymentPage /></Protected>} />
              <Route path="/orders" element={<Protected><OrdersPage /></Protected>} />
              <Route path="/pt-detail" element={<Protected><PtDetailPage /></Protected>} />
              <Route path="/pt-booking" element={<Protected><PtBookingPage /></Protected>} />
              <Route path="/pt-schedule" element={<Protected><PtSchedulePage /></Protected>} />
              <Route path="/notifications" element={<Protected><NotificationsPage /></Protected>} />
              <Route path="/transaction-history" element={<Protected><TransactionHistoryPage /></Protected>} />
              <Route path="/password-change" element={<Protected><PasswordChangePage /></Protected>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </UiFeedbackProvider>
    </AuthProvider>
  );
}
