import { useCallback, useEffect, useMemo, useState } from 'react';
import { Receipt, Plus, Trash2, Tags, Wallet } from 'lucide-react';
import { supabase, formatMoney, type Expense, type ExpenseCategory, type PaymentMethod, type TransferAccount } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button, EmptyState } from '@/components/ui';

export default function Expenses() {
  const { settings, user, paymentMethods, transferAccounts } = useApp();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [open, setOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState('');
  const [form, setForm] = useState({ category_id: '', amount: 0, notes: '', payment_method_id: '', transfer_account_id: '' });
  const [busy, setBusy] = useState(false);
  const [filterCat, setFilterCat] = useState('');

  const currency = settings?.currency ?? '₪';

  const load = useCallback(async () => {
    const [e, c] = await Promise.all([
      supabase.from('expenses').select('*').order('created_at', { ascending: false }),
      supabase.from('expense_categories').select('*').order('name'),
    ]);
    setExpenses(e.data ?? []);
    setCategories(c.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(
    () => (filterCat ? expenses.filter((e) => e.category_id === filterCat) : expenses),
    [expenses, filterCat],
  );

  const totalFiltered = filtered.reduce((s, e) => s + e.amount, 0);
  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of filtered) {
      const cat = categories.find((c) => c.id === e.category_id);
      const key = cat?.name ?? 'بدون تصنيف';
      map.set(key, (map.get(key) ?? 0) + e.amount);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [filtered, categories]);

  const save = async () => {
    if (!form.amount || form.amount <= 0) return;
    setBusy(true);
    const pm: PaymentMethod | undefined = form.payment_method_id
      ? paymentMethods.find((m) => m.id === form.payment_method_id)
      : undefined;
    await supabase.from('expenses').insert({
      category_id: form.category_id || null,
      amount: Number(form.amount),
      notes: form.notes.trim() || null,
      payment_method_id: form.payment_method_id || null,
      transfer_account_id: form.transfer_account_id || null,
      user_id: user?.id ?? null,
    });
    // Money left the store via a transfer account: record it for account balances
    if (form.transfer_account_id) {
      await supabase.from('payments').insert({
        direction: 'out',
        amount: Number(form.amount),
        method: pm?.name ?? 'مصروف',
        transfer_account_id: form.transfer_account_id,
        user_id: user?.id ?? null,
        notes: 'مصروف',
      });
    }
    setOpen(false);
    setForm({ category_id: '', amount: 0, notes: '', payment_method_id: '', transfer_account_id: '' });
    setBusy(false);
    load();
  };

  const remove = async (e: Expense) => {
    if (!confirm('حذف هذا المصروف؟')) return;
    await supabase.from('expenses').delete().eq('id', e.id);
    load();
  };

  const addCategory = async () => {
    if (!newCat.trim()) return;
    const { error } = await supabase.from('expense_categories').insert({ name: newCat.trim() });
    if (error) {
      alert('هذا التصنيف موجود بالفعل');
      return;
    }
    setNewCat('');
    load();
  };

  const removeCategory = async (c: ExpenseCategory) => {
    if (!confirm(`حذف التصنيف "${c.name}"؟ المصروفات المرتبطة به ستبقى بدون تصنيف.`)) return;
    await supabase.from('expense_categories').delete().eq('id', c.id);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className={`flex-1 rounded-xl border border-slate-200 px-3 py-2.5 bg-white ${inputClass}`}>
          <option value="">كل التصنيفات</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setCatOpen(true)}>
            <Tags size={16} className="inline ml-1" /> التصنيفات
          </Button>
          <Button onClick={() => setOpen(true)}>
            <Plus size={16} className="inline ml-1" /> مصروف جديد
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-gradient-to-br from-rose-500 to-rose-600 text-white p-5 shadow-lg shadow-rose-500/20">
          <Wallet size={20} className="opacity-80" />
          <p className="text-sm opacity-80 mt-2">إجمالي المصروفات</p>
          <p className="text-2xl font-extrabold mt-1">{formatMoney(totalFiltered, currency)}</p>
        </div>
        {byCategory.slice(0, 2).map(([name, total]) => (
          <div key={name} className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
            <p className="text-sm text-slate-500">{name}</p>
            <p className="text-2xl font-extrabold text-slate-800 mt-1">{formatMoney(total, currency)}</p>
          </div>
        ))}
      </div>

      {byCategory.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="font-bold text-slate-800 mb-4 text-sm">توزيع المصروفات حسب التصنيف</h3>
          <div className="space-y-3">
            {byCategory.map(([name, total]) => {
              const pct = totalFiltered ? (total / totalFiltered) * 100 : 0;
              return (
                <div key={name}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-semibold text-slate-700">{name}</span>
                    <span className="font-bold text-slate-800">{formatMoney(total, currency)}</span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-l from-rose-400 to-rose-500 transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {filtered.length ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-right px-4 py-3 font-semibold">التصنيف</th>
                  <th className="text-right px-4 py-3 font-semibold">ملاحظات</th>
                  <th className="text-right px-4 py-3 font-semibold">طريقة الدفع</th>
                  <th className="text-left px-4 py-3 font-semibold">المبلغ</th>
                  <th className="text-right px-4 py-3 font-semibold">التاريخ</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((e) => {
                  const cat = categories.find((c) => c.id === e.category_id);
                  const acc = transferAccounts.find((a) => a.id === e.transfer_account_id);
                  return (
                    <tr key={e.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3 font-bold text-slate-800">{cat?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-500">{e.notes ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600">
                        {acc ? acc.name : paymentMethods.find((m) => m.id === e.payment_method_id)?.name ?? '—'}
                      </td>
                      <td className="px-4 py-3 text-left font-bold text-rose-600">{formatMoney(e.amount, currency)}</td>
                      <td className="px-4 py-3 text-slate-500 text-xs">{new Date(e.created_at).toLocaleDateString('ar-EG')}</td>
                      <td className="px-4 py-3">
                        <button onClick={() => remove(e)} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition justify-end">
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <EmptyState icon={<Receipt size={28} />} title="لا توجد مصروفات" hint="سجّل مصروفك الأول" />
      )}

      {/* New expense modal */}
      <Modal open={open} onClose={() => setOpen(false)} title="تسجيل مصروف">
        <div className="space-y-4">
          <Field label="التصنيف">
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className={inputClass}>
              <option value="">— اختر تصنيفًا —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="المبلغ *">
            <input type="number" min={0} value={form.amount || ''} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} className={inputClass} />
          </Field>
          <Field label="طريقة الدفع">
            <select
              value={form.payment_method_id}
              onChange={(e) => setForm({ ...form, payment_method_id: e.target.value, transfer_account_id: '' })}
              className={inputClass}
            >
              <option value="">— اختر —</option>
              {paymentMethods.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </Field>
          {form.payment_method_id && transferAccounts.length > 0 && (
            <Field label="حساب التحويل (إذا الدفع تحويل)">
              <select value={form.transfer_account_id} onChange={(e) => setForm({ ...form, transfer_account_id: e.target.value })} className={inputClass}>
                <option value="">— كاش / بدون —</option>
                {transferAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="ملاحظات">
            <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputClass} />
          </Field>
          <Button className="w-full" onClick={save} disabled={busy || form.amount <= 0}>حفظ المصروف</Button>
        </div>
      </Modal>

      {/* Categories modal */}
      <Modal open={catOpen} onClose={() => setCatOpen(false)} title="تصنيفات المصروفات">
        <div className="flex gap-2 mb-4">
          <input placeholder="تصنيف جديد (مثال: أمن وحراسة)" value={newCat} onChange={(e) => setNewCat(e.target.value)} className={inputClass} />
          <Button onClick={addCategory}><Plus size={16} /></Button>
        </div>
        <div className="space-y-2">
          {categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <span className="font-semibold text-slate-700">{c.name}</span>
              <button onClick={() => removeCategory(c)} className="p-1.5 text-slate-400 hover:text-rose-600 transition"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}
