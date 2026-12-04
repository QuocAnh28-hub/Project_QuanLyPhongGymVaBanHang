import {
  requestRecoveryCode,
  verifyRecoveryCode,
  changeRecoveredPassword,
} from '@/lib/recovery-api';
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { readLocal, writeLocal } from '@/lib/local-store';
import {
  API_TOKEN,
  API_TOKEN_EXPIRES_AT,
  isActiveCustomer,
  isTokenExpired,
  loginAccount,
  logoutAccount,
  normalizeExpiresAtMs,
  registerAccount,
  restoreAccount,
  subscribeUnauthorized,
  type ApiAccount,
} from '@/lib/account-api';
import { getMemberProfile } from '@/lib/profile-api';

type Account = {
  accountId: number | null;
  name: string;
  email: string;
  phone: string;
  password: string;
  role: 'member';
  avatar: string | null;
  height: number | null;
  weight: number | null;
  birthDate: string | null;
  fitnessGoal: string | null;
};
type Registration = Pick<Account, 'name' | 'email' | 'phone' | 'password'> & {
  fitnessGoal?: string;
};
type Recovery = {
  email: string;
  verified: boolean;
  resetToken?: string;
  resendAt: number;
};
type AuthValue = {
  ready: boolean;
  user: Omit<Account, 'password'> | null;
  savedCredential: string;
  login: (
    credential: string,
    password: string,
    remember: boolean
  ) => Promise<boolean>;
  register: (account: Registration) => Promise<string | null>;
  logout: () => Promise<void>;
  beginRecovery: (email: string) => Promise<void>;
  verifyOtp: (code: string) => Promise<boolean>;
  resetPassword: (password: string) => Promise<boolean>;
  recovery: Recovery | null;
  refreshUser: () => Promise<void>;
};

const REMEMBERED = 'qa-gym-dev-credential-v2';
const AuthContext = createContext<AuthValue | null>(null);

async function profileIdentity(
  account: ApiAccount
): Promise<Omit<Account, 'password'>> {
  const profile = await getMemberProfile(account.TaiKhoanID);
  return {
    accountId: account.TaiKhoanID,
    name: profile.HoTen,
    email: account.Email,
    phone: profile.SoDienThoai || '',
    role: 'member',
    avatar: profile.AnhDaiDien,
    height: profile.ChieuCao,
    weight: profile.CanNang,
    birthDate: profile.NgaySinh,
    fitnessGoal: profile.MucTieuTheHinh,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<AuthValue['user']>(null);
  const [savedCredential, setSavedCredential] = useState('');
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(null);

  useEffect(() => {
    return subscribeUnauthorized(() => {
      setUser(null);
      setRecovery(null);
      setSessionExpiresAt(null);
    });
  }, []);

  useEffect(() => {
    if (!sessionExpiresAt) return;
    const delayMs = Math.min(
      Math.max(0, sessionExpiresAt - Date.now()),
      2147483647
    );
    const timer = setTimeout(() => {
      void writeLocal(API_TOKEN, null).catch(() => {});
      void writeLocal(API_TOKEN_EXPIRES_AT, null).catch(() => {});
      setUser(null);
      setRecovery(null);
      setSessionExpiresAt(null);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [sessionExpiresAt]);

  useEffect(() => {
    (async () => {
      try {
        const [remembered, apiSession, expiresRaw] = await Promise.all([
          readLocal(REMEMBERED),
          readLocal(API_TOKEN),
          readLocal(API_TOKEN_EXPIRES_AT),
        ]);
        if (apiSession && isTokenExpired(expiresRaw)) {
          await Promise.all([
            writeLocal(API_TOKEN, null).catch(() => {}),
            writeLocal(API_TOKEN_EXPIRES_AT, null).catch(() => {}),
          ]);
        } else if (apiSession) {
          const account = await restoreAccount();
          if (account && isActiveCustomer(account)) {
            setUser(await profileIdentity(account));
            setSessionExpiresAt(normalizeExpiresAtMs(expiresRaw));
          } else {
            await Promise.all([
              writeLocal(API_TOKEN, null).catch(() => {}),
              writeLocal(API_TOKEN_EXPIRES_AT, null).catch(() => {}),
            ]);
          }
        }
        setSavedCredential(remembered ?? '');
      } catch {
        setUser(null);
        setSessionExpiresAt(null);
      } finally {
        setReady(true);
      }
    })();
  }, []);
  async function login(
    credential: string,
    password: string,
    remember: boolean
  ) {
    const session = await loginAccount(credential.trim().toLowerCase(), password);
    const account = session?.account;
    if (!session || !account || !isActiveCustomer(account)) return false;
    const expiresMs = normalizeExpiresAtMs(session.expiresAt);
    try {
      await writeLocal(API_TOKEN, session.token);
      await writeLocal(
        API_TOKEN_EXPIRES_AT,
        expiresMs ? String(expiresMs) : null
      );
      await writeLocal(REMEMBERED, remember ? credential.trim() : null);
    } catch (error) {
      throw new Error(
        `Không lưu được phiên đăng nhập: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    setSavedCredential(remember ? credential.trim() : '');
    setSessionExpiresAt(expiresMs);
    setUser(await profileIdentity(account));
    return true;
  }
  async function refreshUser() {
    if (!user?.accountId) return;
    const account = await restoreAccount();
    if (account && isActiveCustomer(account))
      setUser(await profileIdentity(account));
  }
  async function register(account: Registration) {
    await registerAccount({
      ...account,
      name: account.name.trim(),
      email: account.email.trim().toLowerCase(),
      phone: account.phone.replace(/\s/g, '').replace(/^\+84/, '0'),
      ...(account.fitnessGoal?.trim() && {
        fitnessGoal: account.fitnessGoal.trim(),
      }),
    });
    return null;
  }
  async function logout() {
    await logoutAccount().catch(() => null);
    await writeLocal(API_TOKEN, null);
    await writeLocal(API_TOKEN_EXPIRES_AT, null);
    setSessionExpiresAt(null);
    setUser(null);
    setRecovery(null);
  }
  async function beginRecovery(email: string) {
    const normalized = email.trim().toLowerCase();
    const result = await requestRecoveryCode(normalized);
    setRecovery({
      email: normalized,
      verified: false,
      resendAt: Date.now() + result.retryAfter * 1000,
    });
  }
  async function verifyOtp(code: string) {
    if (!recovery) return false;
    const result = await verifyRecoveryCode(recovery.email, code);
    if (!result.resetToken) return false;
    setRecovery({ ...recovery, verified: true, resetToken: result.resetToken });
    return true;
  }
  async function resetPassword(password: string) {
    if (!recovery?.verified || !recovery.resetToken) return false;
    await changeRecoveredPassword(
      recovery.email,
      recovery.resetToken,
      password
    );
    setRecovery(null);
    return true;
  }
  return (
    <AuthContext.Provider
      value={{
        ready,
        user,
        savedCredential,
        login,
        register,
        logout,
        refreshUser,
        beginRecovery,
        verifyOtp,
        resetPassword,
        recovery,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider is missing');
  return context;
}
