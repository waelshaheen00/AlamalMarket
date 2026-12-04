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

type AppContextType = {
  settings: Settings | null;
  user: AppUser | null;
  paymentMethods: PaymentMethod[];
  transferAccounts: TransferAccount[];
  loading: boolean;
  refreshSettings: () => Promise<void>;
  refreshPaymentMethods: () => Promise<void>;
  refreshTransferAccounts: () => Promise<void>;
  login: (username: string, password: string) => Promise<string | null>;
  logout: () => void;
  isAdmin: boolean;
};

const AppContext = createContext<AppContextType | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [transferAccounts, setTransferAccounts] = useState<TransferAccount[]>([]);
  const [loading, setLoading] = useState(true);

  const refreshSettings = useCallback(async () => {
    const { data } = await supabase.from('settings').select('*').eq('id', 1).maybeSingle();
    setSettings(data);
  }, []);

  const refreshPaymentMethods = useCallback(async () => {
    const { data } = await supabase
      .from('payment_methods')
      .select('*')
      .order('is_default', { ascending: false });
    setPaymentMethods(data ?? []);
  }, []);

  const refreshTransferAccounts = useCallback(async () => {
    const { data } = await supabase
      .from('transfer_accounts')
      .select('*')
      .order('is_default', { ascending: false });
    setTransferAccounts(data ?? []);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const { data, error } = await supabase
      .from('app_users')
      .select('*')
      .eq('username', username.trim())
      .eq('password', password)
      .eq('is_active', true)
      .maybeSingle();
    if (error) return 'حدث خطأ في الاتصال';
    if (!data) return 'اسم المستخدم أو كلمة المرور غير صحيحة';
    setUser(data as AppUser);
    localStorage.setItem('sm_user', JSON.stringify(data));
    return null;
  }, []);

  const logout = useCallback(() => {
    setUser(null);
    localStorage.removeItem('sm_user');
  }, []);

  useEffect(() => {
    (async () => {
      await Promise.all([refreshSettings(), refreshPaymentMethods(), refreshTransferAccounts()]);
      const saved = localStorage.getItem('sm_user');
      if (saved) {
        try {
          const parsed: AppUser = JSON.parse(saved);
          const { data } = await supabase
            .from('app_users')
            .select('*')
            .eq('id', parsed.id)
            .eq('is_active', true)
            .maybeSingle();
          if (data) setUser(data as AppUser);
          else localStorage.removeItem('sm_user');
        } catch {
          localStorage.removeItem('sm_user');
        }
      }
      setLoading(false);
    })();
  }, [refreshSettings, refreshPaymentMethods, refreshTransferAccounts]);

  const value = useMemo(
    () => ({
      settings,
      user,
      paymentMethods,
      transferAccounts,
      loading,
      refreshSettings,
      refreshPaymentMethods,
      refreshTransferAccounts,
      login,
      logout,
      isAdmin: user?.role === 'admin',
    }),
    [settings, user, paymentMethods, transferAccounts, loading, refreshSettings, refreshPaymentMethods, refreshTransferAccounts, login, logout],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
