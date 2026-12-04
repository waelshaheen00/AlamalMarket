import { useCallback, useEffect, useMemo, useState } from 'react';
import { TrendingUp, DollarSign, ShoppingBag, AlertTriangle, FileDown, Wallet, Receipt, ArrowDownLeft, ArrowUpRight, PiggyBank } from 'lucide-react';
import { supabase, formatMoney, type Sale, type SaleItem, type Product, type Payment, type Expense, type TransferAccount } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { EmptyState } from '@/components/ui';

type MethodStat = { name: string; total: number; count: number };

export default function Reports() {
  const { settings, paymentMethods, transferAccounts } = useApp();
  const [sales, setSales] = useState<Sale[]>([]);
  const [saleItems, setSaleItems] = useState<SaleItem[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [range, setRange] = useState<'today' | 'week' | 'month' | 'all'>('today');

  const currency = settings?.currency ?? '₪';

  const load = useCallback(async () => {
    const [s, si, p, pay, exp] = await Promise.all([
      supabase.from('sales').select('*').order('created_at', { ascending: false }),
      supabase.from('sale_items').select('*'),
      supabase.from('products').select('*').order('name'),
      supabase.from('payments').select('*'),
      supabase.from('expenses').select('*'),
    ]);
    setSales(s.data ?? []);
    setSaleItems(si.data ?? []);
    setProducts(p.data ?? []);
    setPayments(pay.data ?? []);
    setExpenses(exp.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rangeStart = useMemo(() => {
    const now = new Date();
    if (range === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const days = range === 'week' ? 7 : 30;
    return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  }, [range]);

  const inRange = useCallback(
    (dateStr: string) => range === 'all' || new Date(dateStr) >= rangeStart,
    [range, rangeStart],
  );

  const filtered = useMemo(() => sales.filter((s) => inRange(s.created_at)), [sales, inRange]);

  const stats = useMemo(() => {
    const total = filtered.reduce((s, x) => s + x.total, 0);
    const count = filtered.length;
    const debt = filtered.filter((s) => s.is_debt).reduce((s, x) => s + x.total, 0);
    const discounts = filtered.reduce((s, x) => s + x.discount, 0);
    const taxCollected = filtered.reduce((s, x) => s + x.tax, 0);
    const collected = filtered.filter((s) => !s.is_debt).reduce((s, x) => s + x.total, 0);
    // Real profit: (line total - buy cost of sold items)
    const costOfSold = filtered.reduce((s, x) => {
      const its = saleItems.filter((i) => i.sale_id === x.id);
      return s + its.reduce((c, i) => {
        const prod = products.find((p) => p.id === i.product_id);
        return c + (prod ? prod.buy_price * i.quantity : 0);
      }, 0);
    }, 0);
    const grossProfit = total - taxCollected - costOfSold;
    const expTotal = expenses.filter((e) => inRange(e.created_at)).reduce((s, e) => s + e.amount, 0);
    const netProfit = grossProfit - expTotal;
    return { total, count, debt, discounts, taxCollected, collected, costOfSold, grossProfit, expTotal, netProfit };
  }, [filtered, saleItems, products, expenses, inRange]);

  const byMethod = useMemo<MethodStat[]>(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const s of filtered) {
      const m = paymentMethods.find((pm) => pm.id === s.payment_method_id);
      const key = s.is_debt ? 'دين' : m?.name ?? 'غير محدد';
      const prev = map.get(key) ?? { total: 0, count: 0 };
      map.set(key, { total: prev.total + s.total, count: prev.count + 1 });
    }
    return [...map.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total - a.total);
  }, [filtered, paymentMethods]);

  // Account balances (all time): money in minus money out per transfer account
  const accountBalances = useMemo(() => {
    return transferAccounts.map((a: TransferAccount) => {
      const inTotal = payments
        .filter((p) => p.transfer_account_id === a.id && p.direction === 'in')
        .reduce((s, p) => s + p.amount, 0);
      const outTotal = payments
        .filter((p) => p.transfer_account_id === a.id && p.direction === 'out')
        .reduce((s, p) => s + p.amount, 0);
      // Sales paid directly into this account count as money in
      const directSales = sales
        .filter((s) => !s.is_debt && s.transfer_account_id === a.id)
        .reduce((s, x) => s + x.total, 0);
      return { account: a, balance: inTotal + directSales - outTotal };
    });
  }, [transferAccounts, payments, sales]);

  const cashBalance = useMemo(() => {
    // Cash = collected payments and sales not tied to a transfer account, minus expenses paid in cash
    const inCash = payments
      .filter((p) => p.direction === 'in' && !p.transfer_account_id)
      .reduce((s, p) => s + p.amount, 0);
    const outCash = payments
      .filter((p) => p.direction === 'out' && !p.transfer_account_id)
      .reduce((s, p) => s + p.amount, 0);
    const cashSales = sales
      .filter((s) => !s.is_debt && !s.transfer_account_id)
      .reduce((s, x) => s + x.total, 0);
    return inCash + cashSales - outCash;
  }, [payments, sales]);

  const expenseByCategory = useMemo(() => {
    const list = expenses.filter((e) => inRange(e.created_at));
    const map = new Map<string, number>();
    for (const e of list) {
      const key = e.category_id ? `cat:${e.category_id}` : 'none';
      map.set(key, (map.get(key) ?? 0) + e.amount);
    }
    return map;
  }, [expenses, inRange]);

  const [expCats, setExpCats] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => {
    supabase.from('expense_categories').select('id, name').order('name').then(({ data }) => setExpCats(data ?? []));
  }, []);

  const lowStock = useMemo(() => products.filter((p) => p.stock <= p.min_stock), [products]);

  const rangeLabels = { today: 'اليوم', week: 'آخر 7 أيام', month: 'آخر 30 يومًا', all: 'الكل' };

  const exportCsv = () => {
    const rows = [
      ['فاتورة', 'التاريخ', 'الإجمالي', 'الخصم', 'الضريبة', 'طريقة الدفع', 'دين؟'],
      ...filtered.map((s) => {
        const m = paymentMethods.find((pm) => pm.id === s.payment_method_id);
        return [`#${s.invoice_no}`, new Date(s.created_at).toLocaleString('ar-EG'), s.total, s.discount, s.tax, s.is_debt ? 'دين' : m?.name ?? '', s.is_debt ? 'نعم' : 'لا'];
      }),
      [],
      ['إجمالي المبيعات', stats.total],
      ['تكلفة البضاعة المباعة', stats.costOfSold],
      ['إجمالي المصروفات', stats.expTotal],
      ['صافي الربح', stats.netProfit],
    ];
    const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `تقرير-المبيعات-${rangeLabels[range]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(Object.keys(rangeLabels) as Array<keyof typeof rangeLabels>).map((r) => (
          <button
            key={r}
            onClick={() => setRange(r)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-all active:scale-[0.98] ${
              range === r ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/20' : 'bg-white border border-slate-200 text-slate-600 hover:border-slate-300'
            }`}
          >
            {rangeLabels[r]}
          </button>
        ))}
        <button onClick={exportCsv} className="rounded-xl px-4 py-2 text-sm font-semibold bg-white border border-slate-200 text-slate-600 hover:border-slate-300 transition flex items-center gap-1.5 mr-auto">
          <FileDown size={15} /> تصدير CSV
        </button>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-5 shadow-lg shadow-emerald-600/20">
          <DollarSign size={20} className="opacity-80" />
          <p className="text-sm opacity-80 mt-2">إجمالي المبيعات</p>
          <p className="text-2xl font-extrabold mt-1">{formatMoney(stats.total, currency)}</p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <ShoppingBag size={20} className="text-slate-400" />
          <p className="text-sm text-slate-500 mt-2">عدد الفواتير</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-1">{stats.count}</p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <TrendingUp size={20} className="text-amber-500" />
          <p className="text-sm text-slate-500 mt-2">مبيعات بالدين</p>
          <p className="text-2xl font-extrabold text-amber-600 mt-1">{formatMoney(stats.debt, currency)}</p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <AlertTriangle size={20} className="text-rose-500" />
          <p className="text-sm text-slate-500 mt-2">أصناف على وشك النفاد</p>
          <p className="text-2xl font-extrabold text-rose-600 mt-1">{lowStock.length}</p>
        </div>
      </div>

      {/* Profit & loss */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
        <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <PiggyBank size={19} className="text-emerald-600" /> حساب الأرباح والخسائر
        </h3>
        <div className="space-y-2.5 text-sm">
          <div className="flex justify-between"><span className="text-slate-600">إجمالي المبيعات</span><span className="font-bold text-emerald-700">{formatMoney(stats.total, currency)}</span></div>
          {stats.discounts > 0 && (
            <div className="flex justify-between"><span className="text-slate-600">الخصومات</span><span className="font-bold text-rose-500">- {formatMoney(stats.discounts, currency)}</span></div>
          )}
          <div className="flex justify-between"><span className="text-slate-600">تكلفة البضاعة المباعة</span><span className="font-bold text-rose-500">- {formatMoney(stats.costOfSold, currency)}</span></div>
          <div className="flex justify-between pt-2 border-t border-slate-100">
            <span className="font-semibold text-slate-700">الربح الإجمالي</span>
            <span className="font-extrabold text-emerald-700">{formatMoney(stats.grossProfit, currency)}</span>
          </div>
          <div className="flex justify-between"><span className="text-slate-600">إجمالي المصروفات</span><span className="font-bold text-rose-500">- {formatMoney(stats.expTotal, currency)}</span></div>
          <div className="flex justify-between pt-2 border-t-2 border-emerald-100">
            <span className="font-bold text-slate-800">صافي الربح</span>
            <span className={`text-lg font-extrabold ${stats.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{formatMoney(stats.netProfit, currency)}</span>
          </div>
        </div>
      </div>

      {/* Account balances */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
        <h3 className="font-bold text-slate-800 mb-4 flex items-center gap-2">
          <Wallet size={19} className="text-emerald-600" /> أرصدة الحسابات (حتى تاريخه)
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 px-4 py-3">
            <p className="text-xs text-emerald-700 font-semibold flex items-center gap-1.5"><Receipt size={13} /> كاش (الصندوق)</p>
            <p className="text-xl font-extrabold text-emerald-700 mt-1">{formatMoney(cashBalance, currency)}</p>
          </div>
          {accountBalances.map(({ account, balance }) => (
            <div key={account.id} className="rounded-xl bg-slate-50 border border-slate-100 px-4 py-3">
              <p className="text-xs text-slate-500 font-semibold flex items-center gap-1.5">
                {account.name}
              </p>
              <p className={`text-xl font-extrabold mt-1 ${balance >= 0 ? 'text-slate-800' : 'text-rose-600'}`}>{formatMoney(balance, currency)}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-sm">
          <div className="flex justify-between"><span className="text-slate-500 flex items-center gap-1.5"><ArrowDownLeft size={15} className="text-emerald-600" /> تحصيلات مسجلة</span><span className="font-bold text-emerald-700">{formatMoney(payments.filter((p) => p.direction === 'in').reduce((s, p) => s + p.amount, 0), currency)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500 flex items-center gap-1.5"><ArrowUpRight size={15} className="text-rose-500" /> سدادات ومصروفات مسجلة</span><span className="font-bold text-rose-600">{formatMoney(payments.filter((p) => p.direction === 'out').reduce((s, p) => s + p.amount, 0), currency)}</span></div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="font-bold text-slate-800 mb-4">المبيعات حسب طريقة الدفع</h3>
          {byMethod.length ? (
            <div className="space-y-3">
              {byMethod.map((m) => {
                const pct = stats.total ? (m.total / stats.total) * 100 : 0;
                return (
                  <div key={m.name}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-semibold text-slate-700">{m.name} <span className="text-slate-400 text-xs">({m.count} فاتورة)</span></span>
                      <span className="font-bold text-slate-800">{formatMoney(m.total, currency)}</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-l from-emerald-500 to-teal-500 transition-all duration-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-400 py-6 text-center">لا توجد مبيعات في هذه الفترة</p>
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="font-bold text-slate-800 mb-4">المصروفات حسب التصنيف</h3>
          {expenseByCategory.size ? (
            <div className="space-y-3">
              {[...expenseByCategory.entries()].map(([key, total]) => {
                const name = key === 'none' ? 'بدون تصنيف' : expCats.find((c) => c.id === key.slice(4))?.name ?? '—';
                const pct = stats.expTotal ? (total / stats.expTotal) * 100 : 0;
                return (
                  <div key={key}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="font-semibold text-slate-700">{name}</span>
                      <span className="font-bold text-rose-600">{formatMoney(total, currency)}</span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full rounded-full bg-gradient-to-l from-rose-400 to-rose-500 transition-all duration-500" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-400 py-6 text-center">لا توجد مصروفات في هذه الفترة</p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="font-bold text-slate-800 mb-4">أصناف تحتاج إعادة توريد</h3>
          {lowStock.length ? (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {lowStock.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-xl bg-rose-50/60 px-4 py-2.5 text-sm">
                  <span className="font-semibold text-slate-700">{p.name}</span>
                  <span className="font-bold text-rose-600">{p.stock} {p.unit}</span>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={<AlertTriangle size={24} />} title="المخزون بحالة جيدة" />
          )}
        </div>

        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="font-bold text-slate-800 mb-4">ملخص الفترة</h3>
          <div className="space-y-2.5 text-sm">
            <div className="flex justify-between"><span className="text-slate-600">التحصيل النقدي الفوري (غير الدين)</span><span className="font-bold text-emerald-700">{formatMoney(stats.collected, currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">الضريبة المحصلة</span><span className="font-bold text-slate-700">{formatMoney(stats.taxCollected, currency)}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">عدد الفواتير</span><span className="font-bold text-slate-700">{stats.count}</span></div>
            <div className="flex justify-between"><span className="text-slate-600">متوسط الفاتورة</span><span className="font-bold text-slate-700">{formatMoney(stats.count ? stats.total / stats.count : 0, currency)}</span></div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b bg-slate-50/80">
          <h3 className="font-bold text-slate-800">أحدث الفواتير</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="text-right px-4 py-3 font-semibold">رقم</th>
                <th className="text-right px-4 py-3 font-semibold">التاريخ</th>
                <th className="text-left px-4 py-3 font-semibold">الإجمالي</th>
                <th className="text-right px-4 py-3 font-semibold">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {filtered.slice(0, 15).map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-mono text-slate-500">#{s.invoice_no}</td>
                  <td className="px-4 py-3 text-slate-600">{new Date(s.created_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td className="px-4 py-3 text-left font-bold text-emerald-700">{formatMoney(s.total, currency)}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${s.is_debt ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                      {s.is_debt ? 'دين' : 'مدفوعة'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!filtered.length && <p className="text-center text-slate-400 py-8 text-sm">لا توجد فواتير في هذه الفترة</p>}
        </div>
      </div>
    </div>
  );
}
