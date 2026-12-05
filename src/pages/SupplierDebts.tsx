import { useCallback, useEffect, useMemo, useState } from 'react';
import { Truck, HandCoins, Plus, Package, Trash2, Pencil, Search } from 'lucide-react';
import { supabase, formatMoney, type Supplier, type SupplierPurchase, type Product, type Payment } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button, EmptyState } from '@/components/ui';

export default function SupplierDebts() {
  const { settings, user, transferAccounts, paymentMethods } = useApp();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<SupplierPurchase[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Supplier | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payAccountId, setPayAccountId] = useState('');
  const [supForm, setSupForm] = useState({ name: '', phone: '', address: '', notes: '' });
  const [purForm, setPurForm] = useState({ product_id: '', quantity: 1, unit_cost: 0, is_debt: false, notes: '', payment_method_id: '', transfer_account_id: '' });
  const [busy, setBusy] = useState(false);

  const currency = settings?.currency ?? '₪';

  const load = useCallback(async () => {
    const [s, p, pay, prod] = await Promise.all([
      supabase.from('suppliers').select('*').order('name'),
      supabase.from('supplier_purchases').select('*').order('created_at', { ascending: false }),
      supabase.from('payments').select('*').eq('direction', 'out').order('created_at', { ascending: false }),
      supabase.from('products').select('*').order('name'),
    ]);
    setSuppliers(s.data ?? []);
    setPurchases(p.data ?? []);
    setPayments(pay.data ?? []);
    setProducts(prod.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const debts = useMemo(() => {
    return suppliers
      .map((supplier) => {
        const supPurchases = purchases.filter((p) => p.supplier_id === supplier.id && p.is_debt);
        const owed = supPurchases.reduce((sum, p) => sum + p.total, 0);
        const paid = payments
          .filter((p) => p.supplier_id === supplier.id)
          .reduce((sum, p) => sum + p.amount, 0);
        return { supplier, debt: owed - paid };
      })
      .sort((a, b) => b.debt - a.debt);
  }, [suppliers, purchases, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return debts;
    return debts.filter((d) => d.supplier.name.toLowerCase().includes(q));
  }, [debts, search]);

  const supplierPurchases = useCallback(
    (id: string) => purchases.filter((p) => p.supplier_id === id).slice(0, 8),
    [purchases],
  );
  const supplierPayments = useCallback(
    (id: string) => payments.filter((p) => p.supplier_id === id).slice(0, 8),
    [payments],
  );

   const paySupplier = async () => {
    if (!selected || payAmount <= 0 || busy) return;
    setBusy(true);
    const amount = Number(payAmount);
    const account = transferAccounts.find((a) => a.id === payAccountId);
    const { error: payErr } = await supabase.from('payments').insert({
      direction: 'out',
      supplier_id: selected.id,
      amount,
      method: account ? 'تحويل' : 'كاش',
      transfer_account_id: payAccountId || null,
      user_id: user?.id ?? null,
      notes: 'سداد دين مورد',
    });
    if (payErr) {
      setBusy(false);
      alert('تعذر حفظ الدفعة: ' + payErr.message);
      return;
    }
    // سداد دفعة للمورد يُرصد تلقائيًا في المصروفات ضمن تصنيف "شراء أصناف"
    const { data: cat } = await supabase
      .from('expense_categories')
      .select('id')
      .eq('name', 'شراء أصناف')
      .maybeSingle();
    const methodName = account ? account.name : 'كاش';
    const { error: expErr } = await supabase.from('expenses').insert({
      category_id: cat?.id ?? null,
      amount,
      notes: `سداد دفعة للمورد ${selected.name}`,
      payment_method_id: paymentMethods.find((m) => m.name === methodName)?.id ?? null,
      transfer_account_id: payAccountId || null,
      user_id: user?.id ?? null,
    });
    if (expErr) alert('تم حفظ الدفعة لكن تعذر تسجيلها في المصروفات: ' + expErr.message);
    setPayOpen(false);
    setPayAmount(0);
    setPayAccountId('');
    setBusy(false);
    load();
  };

  const savePurchase = async () => {
    if (!selected || !purForm.product_id || purForm.quantity <= 0) return;
    const product = products.find((p) => p.id === purForm.product_id);
    if (!product) return;
    const total = purForm.quantity * purForm.unit_cost;
    setBusy(true);
    const purchaseCategory = (await supabase.from('expense_categories').select('id').eq('name', 'شراء أصناف').maybeSingle()).data;
    await supabase.from('supplier_purchases').insert({
      supplier_id: selected.id,
      product_id: product.id,
      quantity: purForm.quantity,
      unit_cost: purForm.unit_cost,
      total,
      is_debt: purForm.is_debt,
      notes: purForm.notes || null,
      payment_method_id: purForm.payment_method_id || null,
      transfer_account_id: purForm.transfer_account_id || null,
    });
    await supabase.from('products').update({ stock: product.stock + purForm.quantity }).eq('id', product.id);
    await supabase.from('stock_movements').insert({
      product_id: product.id,
      change: purForm.quantity,
      reason: `توريد من ${selected.name}`,
    });
    // Paid (non-debt) supplies are recorded as an expense under "شراء أصناف"
    if (!purForm.is_debt && purForm.payment_method_id) {
      await supabase.from('expenses').insert({
        category_id: purchaseCategory?.id ?? null,
        amount: total,
        notes: `توريد من ${selected.name}${purForm.notes ? ` — ${purForm.notes}` : ''}`,
        payment_method_id: purForm.payment_method_id,
        transfer_account_id: purForm.transfer_account_id || null,
        user_id: user?.id ?? null,
      });
      // Money left a transfer account: record the movement for balances
      if (purForm.transfer_account_id) {
        await supabase.from('payments').insert({
          direction: 'out',
          amount: total,
          method: paymentMethods.find((m) => m.id === purForm.payment_method_id)?.name ?? 'شراء أصناف',
          transfer_account_id: purForm.transfer_account_id,
          user_id: user?.id ?? null,
          notes: `شراء أصناف من ${selected.name}`,
        });
      }
    }
    setPurchaseOpen(false);
    setBusy(false);
    load();
  };

  const saveSupplier = async () => {
    if (!supForm.name.trim()) return;
    setBusy(true);
    const payload = {
      name: supForm.name.trim(),
      phone: supForm.phone.trim() || null,
      address: supForm.address.trim() || null,
      notes: supForm.notes.trim() || null,
    };
    if (editingSupplier) {
      await supabase.from('suppliers').update(payload).eq('id', editingSupplier.id);
    } else {
      await supabase.from('suppliers').insert(payload);
    }
    setSupplierOpen(false);
    setBusy(false);
    load();
  };

  const removeSupplier = async (s: Supplier) => {
    if (!confirm(`حذف المورد "${s.name}"؟`)) return;
    await supabase.from('suppliers').delete().eq('id', s.id);
    load();
  };

  const totalDebt = debts.reduce((s, d) => s + Math.max(0, d.debt), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          placeholder="بحث باسم المورد..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
        />
        <Button
          onClick={() => {
            setEditingSupplier(null);
            setSupForm({ name: '', phone: '', address: '', notes: '' });
            setSupplierOpen(true);
          }}
        >
          <Plus size={16} className="inline ml-1" /> مورد جديد
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <p className="text-sm text-slate-500">إجمالي المستحق للموردين</p>
          <p className="text-2xl font-extrabold text-rose-600 mt-1">{formatMoney(totalDebt, currency)}</p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <p className="text-sm text-slate-500">عدد الموردين</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-1">{suppliers.length}</p>
        </div>
      </div>

      {filtered.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map(({ supplier, debt }) => (
            <div
              key={supplier.id}
              className="group rounded-2xl bg-white border border-slate-100 shadow-sm p-5 hover:shadow-md transition-all cursor-pointer"
              onClick={() => setSelected(supplier)}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-bold text-slate-800">{supplier.name}</p>
                  {supplier.phone && <p className="text-xs text-slate-400 mt-0.5" dir="ltr">{supplier.phone}</p>}
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${debt > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}>
                  {debt > 0 ? formatMoney(debt, currency) : 'مسدد'}
                </span>
              </div>
              <div className="flex gap-1 justify-end mt-3 opacity-0 group-hover:opacity-100 transition-opacity" onClick={(e) => e.stopPropagation()}>
                <button
                  onClick={() => {
                    setEditingSupplier(supplier);
                    setSupForm({ name: supplier.name, phone: supplier.phone ?? '', address: supplier.address ?? '', notes: supplier.notes ?? '' });
                    setSupplierOpen(true);
                  }}
                  className="p-2 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                >
                  <Pencil size={15} />
                </button>
                <button onClick={() => removeSupplier(supplier)} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={<Truck size={28} />} title="لا يوجد موردين" hint="أضف موردًا جديدًا للبدء" />
      )}

      {/* Supplier details modal */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={`حساب: ${selected?.name ?? ''}`} wide>
        {selected && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => { setPayAmount(0); setPayAccountId(''); setPayOpen(true); }}>
                <HandCoins size={16} className="inline ml-1" /> سداد دفعة
              </Button>
              <Button variant="outline" onClick={() => { setPurForm({ product_id: '', quantity: 1, unit_cost: 0, is_debt: true, notes: '', payment_method_id: '', transfer_account_id: '' }); setPurchaseOpen(true); }}>
                <Package size={16} className="inline ml-1" /> تسجيل توريد
              </Button>
            </div>

            <div>
              <h4 className="font-bold text-slate-700 mb-2 text-sm">أحدث التوريدات</h4>
              <div className="space-y-2">
                {supplierPurchases(selected.id).map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
                    <span className="text-slate-600">
                      {products.find((pr) => pr.id === p.product_id)?.name ?? 'صنف محذوف'} × {p.quantity}
                      {p.is_debt && <span className="text-amber-600 text-xs font-bold mr-2">(دين)</span>}
                    </span>
                    <span className="font-bold text-slate-800">{formatMoney(p.total, currency)}</span>
                  </div>
                ))}
                {!supplierPurchases(selected.id).length && <p className="text-sm text-slate-400">لا توجد توريدات</p>}
              </div>
            </div>

            <div>
              <h4 className="font-bold text-slate-700 mb-2 text-sm">المدفوعات المسددة</h4>
              <div className="space-y-2">
                {supplierPayments(selected.id).map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-xl bg-emerald-50/60 px-4 py-3 text-sm">
                    <span className="text-slate-600">{new Date(p.created_at).toLocaleDateString('ar-EG')}</span>
                    <span className="font-bold text-emerald-700">{formatMoney(p.amount, currency)}</span>
                  </div>
                ))}
                {!supplierPayments(selected.id).length && <p className="text-sm text-slate-400">لا توجد مدفوعات</p>}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Pay supplier */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="سداد دفعة للمورد">
        <div className="space-y-4">
          <Field label="المبلغ">
            <input type="number" min={0} value={payAmount || ''} onChange={(e) => setPayAmount(Number(e.target.value))} className={inputClass} />
          </Field>
          {transferAccounts.length > 0 && (
            <Field label="حساب التحويل (اختياري — إذا كان السداد تحويلًا)">
              <select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)} className={inputClass}>
                <option value="">— كاش / بدون —</option>
                {transferAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </Field>
          )}
          <Button className="w-full" onClick={paySupplier} disabled={busy || payAmount <= 0}>تأكيد السداد</Button>
        </div>
      </Modal>

      {/* Purchase */}
      <Modal open={purchaseOpen} onClose={() => setPurchaseOpen(false)} title="تسجيل توريد جديد">
        <div className="space-y-4">
          <Field label="الصنف">
            <select value={purForm.product_id} onChange={(e) => {
              const prod = products.find((p) => p.id === e.target.value);
              setPurForm({ ...purForm, product_id: e.target.value, unit_cost: prod?.buy_price ?? 0 });
            }} className={inputClass}>
              <option value="">— اختر صنفًا —</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الكمية">
              <input type="number" min={1} value={purForm.quantity} onChange={(e) => setPurForm({ ...purForm, quantity: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="سعر الوحدة">
              <input type="number" min={0} value={purForm.unit_cost} onChange={(e) => setPurForm({ ...purForm, unit_cost: Number(e.target.value) })} className={inputClass} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={purForm.is_debt} onChange={(e) => setPurForm({ ...purForm, is_debt: e.target.checked })} className="w-4 h-4 accent-emerald-600" />
            توريد بالدين (يُضاف إلى حساب المورد)
          </label>
          {!purForm.is_debt && (
            <>
              <Field label="طريقة الدفع *">
                <select
                  value={purForm.payment_method_id}
                  onChange={(e) => setPurForm({ ...purForm, payment_method_id: e.target.value, transfer_account_id: '' })}
                  className={inputClass}
                >
                  <option value="">— اختر —</option>
                  {paymentMethods.map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </Field>
              {purForm.payment_method_id && transferAccounts.length > 0 && (
                <Field label="حساب التحويل (إذا الدفع تحويل)">
                  <select value={purForm.transfer_account_id} onChange={(e) => setPurForm({ ...purForm, transfer_account_id: e.target.value })} className={inputClass}>
                    <option value="">— كاش / بدون —</option>
                    {transferAccounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </Field>
              )}
            </>
          )}
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4 flex justify-between">
            <span className="font-semibold text-emerald-800 text-sm">الإجمالي</span>
            <span className="font-extrabold text-emerald-700">{formatMoney(purForm.quantity * purForm.unit_cost, currency)}</span>
          </div>
          <Button className="w-full" onClick={savePurchase} disabled={busy || !purForm.product_id || (!purForm.is_debt && !purForm.payment_method_id)}>حفظ التوريد</Button>
        </div>
      </Modal>

      {/* Supplier add/edit */}
      <Modal open={supplierOpen} onClose={() => setSupplierOpen(false)} title={editingSupplier ? 'تعديل مورد' : 'مورد جديد'}>
        <div className="space-y-4">
          <Field label="الاسم *">
            <input value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="الهاتف">
            <input dir="ltr" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} className={inputClass} />
          </Field>
          <Field label="العنوان">
            <input value={supForm.address} onChange={(e) => setSupForm({ ...supForm, address: e.target.value })} className={inputClass} />
          </Field>
          <Field label="ملاحظات">
            <textarea value={supForm.notes} onChange={(e) => setSupForm({ ...supForm, notes: e.target.value })} className={`${inputClass} h-20 resize-none`} />
          </Field>
          <Button className="w-full" onClick={saveSupplier} disabled={busy}>حفظ</Button>
        </div>
      </Modal>
    </div>
  );
}
