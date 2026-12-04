import { useState } from 'react';
import {
  LayoutDashboard,
  ScanBarcode,
  Boxes,
  Users,
  Truck,
  BarChart3,
  Settings as SettingsIcon,
  LogOut,
  Menu,
  X,
  ShoppingCart,
  Receipt,
} from 'lucide-react';
import { AppProvider, useApp } from '@/context/AppContext';
import Login from '@/pages/Login';
import Dashboard from '@/pages/Dashboard';
import POS from '@/pages/POS';
import Products from '@/pages/Products';
import CustomerDebts from '@/pages/CustomerDebts';
import SupplierDebts from '@/pages/SupplierDebts';
import Reports from '@/pages/Reports';
import Settings from '@/pages/Settings';
import Expenses from '@/pages/Expenses';
import CustomerPortal from '@/pages/CustomerPortal';
import type { Customer } from '@/lib/supabase';

type PageKey = 'dashboard' | 'pos' | 'products' | 'customerDebts' | 'supplierDebts' | 'expenses' | 'reports' | 'settings';

const navItems: { key: PageKey; label: string; icon: typeof ScanBarcode; adminOnly?: boolean }[] = [
  { key: 'dashboard', label: 'لوحة التحكم', icon: LayoutDashboard },
  { key: 'pos', label: 'نقطة البيع', icon: ScanBarcode },
  { key: 'products', label: 'الأصناف والمخزون', icon: Boxes },
  { key: 'customerDebts', label: 'ديون الزبائن', icon: Users },
  { key: 'supplierDebts', label: 'الموردين والديون', icon: Truck },
  { key: 'expenses', label: 'المصروفات', icon: Receipt },
  { key: 'reports', label: 'التقارير', icon: BarChart3 },
  { key: 'settings', label: 'الإعدادات', icon: SettingsIcon, adminOnly: true },
];

function Shell() {
  const { settings, user, logout, isAdmin, loading } = useApp();
  const [page, setPage] = useState<PageKey>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [customer, setCustomer] = useState<Customer | null>(() => {
    try {
      const raw = sessionStorage.getItem('sm_customer');
      return raw ? (JSON.parse(raw) as Customer) : null;
    } catch {
      return null;
    }
  });
  // رابط مباشر للزبائن: ‎#/portal‎ — صفحة دخول وبوابة منفصلة تمامًا عن البرنامج
  const portalLink = typeof window !== 'undefined' && window.location.hash === '#/portal';

  const customerLogin = (c: Customer) => {
    try { sessionStorage.setItem('sm_customer', JSON.stringify(c)); } catch { /* ignore */ }
    setCustomer(c);
  };
  const customerLogout = () => {
    try { sessionStorage.removeItem('sm_customer'); } catch { /* ignore */ }
    setCustomer(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-12 h-12 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // بوابة الزبون: شاشة مستقلة بدون أي قوائم أو صلاحيات البرنامج
  if (customer) return <CustomerPortal customer={customer} onLogout={customerLogout} />;
  if (portalLink) return <Login onCustomerLogin={customerLogin} customerOnly />;
  if (!user) return <Login onCustomerLogin={customerLogin} />;

  const visibleNav = navItems.filter((n) => !n.adminOnly || isAdmin);
  const current = navItems.find((n) => n.key === page);

  const navigate = (key: PageKey) => {
    setPage(key);
    setMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row" dir="rtl">
      {/* Sidebar - desktop */}
      <aside className="hidden lg:flex flex-col w-64 bg-emerald-950 text-emerald-50 fixed inset-y-0 right-0 z-30">
        <div className="flex items-center gap-3 px-5 py-6 border-b border-emerald-900">
          {settings?.logo_url ? (
            <img src={settings.logo_url} alt="logo" className="w-11 h-11 rounded-xl object-cover" />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-emerald-600 flex items-center justify-center">
              <ShoppingCart size={22} />
            </div>
          )}
          <div className="min-w-0">
            <p className="font-extrabold truncate">{settings?.store_name ?? 'تطبيق المحاسبة'}</p>
            <p className="text-xs text-emerald-400">{user.full_name || user.username}</p>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {visibleNav.map((item) => (
            <button
              key={item.key}
              onClick={() => navigate(item.key)}
              className={`w-full flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-all ${
                page === item.key
                  ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                  : 'text-emerald-200 hover:bg-emerald-900/60 hover:text-white'
              }`}
            >
              <item.icon size={19} />
              {item.label}
            </button>
          ))}
        </nav>
        <button
          onClick={logout}
          className="flex items-center gap-3 px-7 py-5 text-sm font-semibold text-emerald-300 hover:bg-emerald-900/60 hover:text-white transition-colors border-t border-emerald-900"
        >
          <LogOut size={18} /> تسجيل الخروج
        </button>
      </aside>

      {/* Mobile header */}
      <header className="lg:hidden flex items-center justify-between px-4 py-3 bg-emerald-950 text-white sticky top-0 z-40">
        <div className="flex items-center gap-2.5 min-w-0">
          {settings?.logo_url ? (
            <img src={settings.logo_url} alt="logo" className="w-9 h-9 rounded-lg object-cover" />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center">
              <ShoppingCart size={18} />
            </div>
          )}
          <span className="font-bold truncate">{settings?.store_name}</span>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={logout} className="p-2 rounded-lg hover:bg-emerald-900 transition"><LogOut size={20} /></button>
          <button onClick={() => setMenuOpen(!menuOpen)} className="p-2 rounded-lg hover:bg-emerald-900 transition">
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
        </div>
      </header>

      {/* Mobile menu */}
      {menuOpen && (
        <div className="lg:hidden fixed inset-0 z-30 pt-16 bg-emerald-950/95 backdrop-blur" onClick={() => setMenuOpen(false)}>
          <nav className="p-4 space-y-1">
            {visibleNav.map((item) => (
              <button
                key={item.key}
                onClick={() => navigate(item.key)}
                className={`w-full flex items-center gap-3 rounded-xl px-4 py-3.5 text-base font-semibold transition ${
                  page === item.key ? 'bg-emerald-600 text-white' : 'text-emerald-200'
                }`}
              >
                <item.icon size={20} />
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      )}

      {/* Main */}
      <main className="flex-1 lg:mr-64 p-4 lg:p-6 min-w-0">
        <div className="flex items-center justify-between mb-5">
          <h1 className="text-xl lg:text-2xl font-extrabold text-slate-800 flex items-center gap-2.5">
            {current && <current.icon size={24} className="text-emerald-600" />}
            {current?.label}
          </h1>
        </div>
        <div className="h-[calc(100vh-9rem)] lg:h-[calc(100vh-8.5rem)] overflow-y-auto">
          {page === 'dashboard' && <Dashboard onNavigate={(p) => setPage(p as PageKey)} />}
          {page === 'pos' && <POS />}
          {page === 'products' && <Products />}
          {page === 'customerDebts' && <CustomerDebts />}
          {page === 'supplierDebts' && <SupplierDebts />}
          {page === 'expenses' && <Expenses />}
          {page === 'reports' && <Reports />}
          {page === 'settings' && <Settings />}
        </div>
      </main>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
