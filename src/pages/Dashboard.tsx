import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  TrendingUp,
  Users,
  Truck,
  AlertTriangle,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
  CreditCard,
  DollarSign,
} from 'lucide-react';
import { supabase, formatMoney, type Sale, type Product, type Customer, type Supplier, type Payment, type Expense, type SupplierPurchase } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { EmptyState } from '@/components/ui';

type Range = 'today' | 'week' | 'month';

export default function Dashboard({ onNavigate }: { onNavigate: (page: string) => void }) {
  const { settings, user } = useApp();
  const [sales, setSales] = useState<Sale[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [purchases, setPurchases] = useState<SupplierPurchase[]>([]);
  const [range, setRange] = useState<Range>('today');

  const currency = settings?.currency ?? '₪';

  const load = useCallback(async () => {
    const [s, p, prod, cust, sup, exp, pur] = await Promise.all([
      supabase.from('sales').select('*').order('created_at', { ascending: false }),
      supabase.from('payments').select('*').order('created_at', { ascending: false }),
      supabase.from('products').select('*'),
      supabase.from('customers').select('*'),
      supabase.from('suppliers').select('*'),
      supabase.from('expenses').select('*'),
      supabase.from('supplier_purchases').select('*'),
    ]);
    setSales(s.data ?? []);
    setPayments(p.data ?? []);
    setProducts(prod.data ?? []);
    setCustomers(cust.data ?? []);
    setSuppliers(sup.data ?? []);
    setExpenses(exp.data ?? []);
    setPurchases(pur.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filteredSales = useMemo(() => {
    const now = new Date();
    if (range === 'today') {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      return sales.filter((s) => new Date(s.created_at) >= start);
    }
    const days = range === 'week' ? 7 : 30;
    const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    return sales.filter((s) => new Date(s.created_at) >= start);
  }, [sales, range]);

  const stats = useMemo(() => {
    const cutoff = range === 'today'
      ? new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())
      : new Date(Date.now() - (range === 'week' ? 7 : 30) * 24 * 60 * 60 * 1000);
    const inPeriod = (d: string) => new Date(d) >= cutoff;
    const total = filteredSales.reduce((s, x) => s + x.total, 0);
    const debt = filteredSales.filter((s) => s.is_debt).reduce((s, x) => s + x.total, 0);
    const received = payments.filter((p) => p.direction === 'in' && inPeriod(p.created_at)).reduce((s, p) => s + p.amount, 0);
    const paidOut = payments.filter((p) => p.direction === 'out' && inPeriod(p.created_at)).reduce((s, p) => s + p.amount, 0);
    const expTotal = expenses.filter((e) => inPeriod(e.created_at)).reduce((s, e) => s + e.amount, 0);
    return { total, debt, received, paidOut, expTotal, count: filteredSales.length };
  }, [filteredSales, payments, expenses, range]);

  const customerDebt = useMemo(() => {
    const owed = sales.filter((s) => s.is_debt).reduce((s, x) => s + x.total - (x.paid || 0), 0);
    const collected = payments.filter((p) => p.direction === 'in' && p.customer_id).reduce((s, p) => s + p.amount, 0);
    return Math.round((owed - collected) * 100) / 100;
  }, [sales, payments]);

  const supplierDebt = useMemo(() => {
    const owed = purchases.filter((p) => p.is_debt).reduce((s, p) => s + p.total, 0);
    const settled = payments.filter((p) => p.direction === 'out').reduce((s, p) => s + p.amount, 0);
    return owed - settled;
  }, [purchases, payments]);

  const lowStock = useMemo(() => products.filter((p) => p.stock <= p.min_stock), [products]);
  const expiringSoon = useMemo(() => {
    const limit = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    return products.filter((p) => p.expiry_date && new Date(p.expiry_date) <= limit && new Date(p.expiry_date) >= new Date(new Date().toDateString()));
  }, [products]);
  const expired = useMemo(() => products.filter((p) => p.expiry_date && new Date(p.expiry_date) < new Date(new Date().toDateString())), [products]);

  const recentSales = useMemo(() => sales.slice(0, 8), [sales]);
  const recentPayments = useMemo(() => payments.slice(0, 6), [payments]);

  const rangeLabels = { today: 'اليوم', week: 'آخر 7 أيام', month: 'آخر 30 يومًا' };
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'صباح الخير' : hour < 17 ? 'طاب يومك' : 'مساء الخير';

  const cards = [
    { label: 'إجمالي المبيعات', value: formatMoney(stats.total, currency), icon: TrendingUp, color: 'emerald', page: 'reports' },
    { label: 'مبيعات بالدين', value: formatMoney(stats.debt, currency), icon: Receipt, color: 'amber', page: 'customerDebts' },
    { label: 'تحصيلات من الزبائن', value: formatMoney(stats.received, currency), icon: ArrowDownLeft, color: 'teal', page: 'customerDebts' },
    { label: 'مدفوعات للموردين', value: formatMoney(stats.paidOut, currency), icon: ArrowUpRight, color: 'rose', page: 'supplierDebts' },
  ];

  return (
    <div className="space-y-5">
      {/* Greeting */}
      <div className="rounded-3xl bg-gradient-to-l from-emerald-700 via-emerald-600 to-teal-600 text-white p-6 lg:p-8 shadow-xl shadow-emerald-600/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-emerald-100 text-sm">{greeting}، {user?.full_name || user?.username}</p>
            <h2 className="text-2xl font-extrabold mt-1">{settings?.store_name}</h2>
          </div>
          <div className="flex gap-2">
            {(Object.keys(rangeLabels) as Range[]).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`rounded-xl px-4 py-2 text-sm font-semibold transition-all active:scale-[0.98] ${
                  range === r ? 'bg-white text-emerald-700 shadow' : 'bg-emerald-800/50 text-emerald-100 hover:bg-emerald-800/80'
                }`}
              >
                {rangeLabels[r]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {cards.map((c) => (
          <button
            key={c.label}
            onClick={() => onNavigate(c.page)}
            className="text-right rounded-2xl bg-white border border-slate-100 p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all"
          >
            <c.icon size={20} className={`text-${c.color}-500`} />
            <p className="text-sm text-slate-500 mt-2">{c.label}</p>
            <p className="text-xl font-extrabold text-slate-800 mt-1">{c.value}</p>
          </button>
        ))}
      </div>

      {/* Balances */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <button onClick={() => onNavigate('customerDebts')} className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm hover:shadow-md transition-all text-right">
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center"><Users size={18} /></div>
            <span className="text-sm font-semibold text-slate-600">ديون الزبائن المستحقة</span>
          </div>
          <p className="text-2xl font-extrabold text-rose-600">{formatMoney(Math.max(0, customerDebt), currency)}</p>
          <p className="text-xs text-slate-400 mt-1">{customers.length} زبون مسجل</p>
        </button>
        <button onClick={() => onNavigate('supplierDebts')} className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm hover:shadow-md transition-all text-right">
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center"><Truck size={18} /></div>
            <span className="text-sm font-semibold text-slate-600">مستحقات الموردين</span>
          </div>
          <p className="text-2xl font-extrabold text-amber-600">{formatMoney(Math.max(0, supplierDebt), currency)}</p>
          <p className="text-xs text-slate-400 mt-1">{suppliers.length} مورد مسجل</p>
        </button>
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <div className="flex items-center gap-2.5 mb-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><Wallet size={18} /></div>
            <span className="text-sm font-semibold text-slate-600">المصروفات</span>
          </div>
          <p className="text-2xl font-extrabold text-rose-600">{formatMoney(stats.expTotal, currency)}</p>
          <p className="text-xs text-slate-400 mt-1">مدفوعات للموردين: {formatMoney(stats.paidOut, currency)}</p>
        </div>
      </div>

      {/* Alerts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button onClick={() => onNavigate('products')} className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm hover:shadow-md transition-all text-right">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center"><AlertTriangle size={18} /></div>
              <span className="text-sm font-semibold text-slate-700">أصناف تحتاج إعادة توريد</span>
            </div>
            <span className="text-2xl font-extrabold text-rose-600">{lowStock.length}</span>
          </div>
        </button>
        <button onClick={() => onNavigate('products')} className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm hover:shadow-md transition-all text-right">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center"><CreditCard size={18} /></div>
              <span className="text-sm font-semibold text-slate-700">منتجات قاربت أو انتهت صلاحيتها</span>
            </div>
            <span className="text-2xl font-extrabold text-amber-600">{expiringSoon.length + expired.length}</span>
          </div>
        </button>
      </div>

      {/* Recent activity */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b bg-slate-50/80 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-sm">أحدث الفواتير</h3>
            <button onClick={() => onNavigate('reports')} className="text-xs font-semibold text-emerald-600 hover:underline">عرض الكل</button>
          </div>
          <div className="p-3 space-y-2">
            {recentSales.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-sm">
                <span className="text-slate-500 font-mono text-xs">#{s.invoice_no}</span>
                <span className="text-slate-400 text-xs">{new Date(s.created_at).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
                <span className={`font-bold ${s.is_debt ? 'text-amber-600' : 'text-emerald-700'}`}>{formatMoney(s.total, currency)}</span>
              </div>
            ))}
            {!recentSales.length && <EmptyState icon={<Receipt size={24} />} title="لا توجد فواتير بعد" />}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b bg-slate-50/80 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 text-sm">آخر المدفوعات</h3>
          </div>
          <div className="p-3 space-y-2">
            {recentPayments.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-sm">
                <span className="flex items-center gap-1.5 text-slate-600 text-xs">
                  {p.direction === 'in' ? <ArrowDownLeft size={14} className="text-emerald-600" /> : <ArrowUpRight size={14} className="text-rose-500" />}
                  {p.direction === 'in' ? 'تحصيل من زبون' : 'سداد لمورد'}
                </span>
                <span className="text-slate-400 text-xs">{new Date(p.created_at).toLocaleDateString('ar-EG')}</span>
                <span className={`font-bold ${p.direction === 'in' ? 'text-emerald-700' : 'text-rose-600'}`}>{formatMoney(p.amount, currency)}</span>
              </div>
            ))}
            {!recentPayments.length && <EmptyState icon={<DollarSign size={24} />} title="لا توجد مدفوعات بعد" />}
          </div>
        </div>
      </div>
    </div>
  );
}
