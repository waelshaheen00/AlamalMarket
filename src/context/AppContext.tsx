import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { supabase, type AppUser, type PaymentMethod, type Settings, type TransferAccount } from '@/lib/supabase';
import { getPendingSales, syncPendingSales } from '@/lib/offlineSync';

type AppContextType = {
  settings: Settings | null;
  user: AppUser | null;
  paymentMethods: PaymentMethod[];
  transferAccounts: TransferAccount[];
  loading: boolean;
  isOnline: boolean;
  pendingCount: number;
  refreshPendingCount: () => void;
  triggerSync: () => Promise<number>;
  refreshSettings: () => Promise<void>;
  refreshPaymentMethods: () => Promise<void>;
  refreshTransferAccounts: () => Promise<void>;
  login: (username: string, password: string) => Promise<string | null>;
  logout: () => void;
  isAdmin: boolean;
};

const AppContext = createContext<AppContextType | null>(null);

function saveUserForOffline(u: AppUser) {
  try {
    const list: AppUser[] = JSON.parse(localStorage.getItem('sm_saved_users') || '[]');
    const filtered = list.filter((item) => item.id !== u.id);
    filtered.push(u);
    localStorage.setItem('sm_saved_users', JSON.stringify(filtered));
  } catch {
    // ignore
  }
}

function findOfflineUser(username: string, password: string): AppUser | null {
  try {
    const list: AppUser[] = JSON.parse(localStorage.getItem('sm_saved_users') || '[]');
    const found = list.find(
      (u) => u.username === username.trim() && u.password === password && u.is_active,
    );
    if (found) return found;

    const current = localStorage.getItem('sm_user');
    if (current) {
      const parsed: AppUser = JSON.parse(current);
      if (parsed.username === username.trim() && parsed.password === password) return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(() => {
    try { return JSON.parse(localStorage.getItem('sm_settings') || 'null'); } catch { return null; }
  });
  const [user, setUser] = useState<AppUser | null>(() => {
    try { return JSON.parse(localStorage.getItem('sm_user') || 'null'); } catch { return null; }
  });
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>(() => {
    try { return JSON.parse(localStorage.getItem('sm_methods') || '[]'); } catch { return []; }
  });
  const [transferAccounts, setTransferAccounts] = useState<TransferAccount[]>(() => {
    try { return JSON.parse(localStorage.getItem('sm_accounts') || '[]'); } catch { return []; }
  });
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState<boolean>(navigator.onLine);
  const [pendingCount, setPendingCount] = useState<number>(() => getPendingSales().length);

  const refreshPendingCount = useCallback(() => {
    setPendingCount(getPendingSales().length);
  }, []);

  const triggerSync = useCallback(async () => {
    const count = await syncPendingSales();
    refreshPendingCount();
    return count;
  }, [refreshPendingCount]);

  const refreshSettings = useCallback(async () => {
    if (!navigator.onLine) return;
    const { data } = await supabase.from('settings').select('*').eq('id', 1).maybeSingle();
    if (data) {
      setSettings(data);
      localStorage.setItem('sm_settings', JSON.stringify(data));
    }
  }, []);

  const refreshPaymentMethods = useCallback(async () => {
    if (!navigator.onLine) return;
    const { data } = await supabase
      .from('payment_methods')
      .select('*')
      .order('is_default', { ascending: false });
    if (data) {
      setPaymentMethods(data);
      localStorage.setItem('sm_methods', JSON.stringify(data));
    }
  }, []);

  const refreshTransferAccounts = useCallback(async () => {
    if (!navigator.onLine) return;
    const { data } = await supabase
      .from('transfer_accounts')
      .select('*')
      .order('is_default', { ascending: false });
    if (data) {
      setTransferAccounts(data);
      localStorage.setItem('sm_accounts', JSON.stringify(data));
    }
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const tryOfflineLogin = () => {
      const offlineUser = findOfflineUser(username, password);
      if (offlineUser) {
        setUser(offlineUser);
        localStorage.setItem('sm_user', JSON.stringify(offlineUser));
        return null;
      }
      return 'لا يوجد اتصال بالإنترنت، ويجب تسجيل الدخول مرة واحدة أونلاين أولاً';
    };

    if (!navigator.onLine) {
      return tryOfflineLogin();
    }

    try {
      const { data, error } = await supabase
        .from('app_users')
        .select('*')
        .eq('username', username.trim())
        .eq('password', password)
        .eq('is_active', true)
        .maybeSingle();

      if (error) {
        return tryOfflineLogin();
      }
      if (!data) return 'اسم المستخدم أو كلمة المرور غير صحيحة';

      const appUser = data as AppUser;
      setUser(appUser);
      localStorage.setItem('sm_user', JSON.stringify(appUser));
      saveUserForOffline(appUser);
      return null;
    } catch {
      return tryOfflineLogin();
    }
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    localStorage.removeItem('sm_user');
  }, []);

  useEffect(() => {
    const handleOnline = async () => {
      setIsOnline(true);
      await triggerSync();
      await Promise.all([refreshSettings(), refreshPaymentMethods(), refreshTransferAccounts()]);
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [triggerSync, refreshSettings, refreshPaymentMethods, refreshTransferAccounts]);

  useEffect(() => {
    (async () => {
      if (navigator.onLine) {
        await triggerSync();
        await Promise.all([refreshSettings(), refreshPaymentMethods(), refreshTransferAccounts()]);
        const saved = localStorage.getItem('sm_user');
        if (saved) {
          try {
            const parsed: AppUser = JSON.parse(saved);
            const { data, error } = await supabase
              .from('app_users')
              .select('*')
              .eq('id', parsed.id)
              .eq('is_active', true)
              .maybeSingle();
            if (!error) {
              if (data) {
                setUser(data as AppUser);
                saveUserForOffline(data as AppUser);
              } else {
                localStorage.removeItem('sm_user');
                setUser(null);
              }
            }
          } catch {
            // keep cached user if network fails
          }
        }
      }
      setLoading(false);
    })();
  }, [triggerSync, refreshSettings, refreshPaymentMethods, refreshTransferAccounts]);

  const value = useMemo(
    () => ({
      settings,
      user,
      paymentMethods,
      transferAccounts,
      loading,
      isOnline,
      pendingCount,
      refreshPendingCount,
      triggerSync,
      refreshSettings,
      refreshPaymentMethods,
      refreshTransferAccounts,
      login,
      logout,
      isAdmin: user?.role === 'admin',
    }),
    [
      settings, user, paymentMethods, transferAccounts, loading,
      isOnline, pendingCount, refreshPendingCount, triggerSync,
      refreshSettings, refreshPaymentMethods, refreshTransferAccounts, login, logout,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
