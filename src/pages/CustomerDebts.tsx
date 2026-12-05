import { useCallback, useEffect, useMemo, useState } from 'react';
import { Users, HandCoins, Plus, Receipt, Phone, BadgeCheck, XCircle } from 'lucide-react';
import { supabase, formatMoney, customerBalance, round2, type Customer, type Sale, type Payment, type PaymentRequest } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button, EmptyState } from '@/components/ui';
import { useState } from 'react';
import type { Sale, Payment } from '../lib/supabase';

type CustomerDebt = {
  customer: Customer;
  totalDebt: number;
  saleCount: number;
  const [invoicesPage, setInvoicesPage] = useState(1);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const pageSize = 10;
  
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
};

export default function CustomerDebts() {
  const { settings, user, transferAccounts } = useApp();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Customer | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [addDebtOpen, setAddDebtOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payAccountId, setPayAccountId] = useState('');
  const [debtAmount, setDebtAmount] = useState(0);
  const [debtNote, setDebtNote] = useState('');
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [custForm, setCustForm] = useState({ name: '', phone: '', address: '', debt_limit: 0 });
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);

  const currency = settings?.currency ?? '₪';

  const load = useCallback(async () => {
    const [c, s, p, r] = await Promise.all([
      supabase.from('customers').select('*').order('name'),
      supabase.from('sales').select('*').order('created_at', { ascending: false }),
      supabase.from('payments').select('*').eq('direction', 'in').order('created_at', { ascending: false }),
      supabase.from('payment_requests').select('*, customers(name)').order('created_at', { ascending: false }),
    ]);
    setCustomers(c.data ?? []);
    setSales(s.data ?? []);
    setPayments(p.data ?? []);
    setRequests(r.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const debts = useMemo<CustomerDebt[]>(() => {
    return customers
      .map((customer) => {
        const saleCount = sales.filter((x) => x.customer_id === customer.id && x.is_debt).length;
        const { debt } = customerBalance(customer.id, sales, payments);
        return { customer, totalDebt: debt, saleCount };
      })
      .sort((a, b) => b.totalDebt - a.totalDebt);
  }, [customers, sales, payments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return debts;
    return debts.filter((d) => d.customer.name.toLowerCase().includes(q) || (d.customer.phone ?? '').includes(q));
  }, [debts, search]);

  const customerPayments = useCallback(
    (id: string) => payments.filter((p) => p.customer_id === id).slice(0, 8),
    [payments],
  );

  const customerSales = useCallback(
    (id: string) => sales.filter((s) => s.customer_id === id).slice(0, 8),
    [sales],
  );

  const currentDebt = (id: string) => customerBalance(id, sales, payments).debt;

  const receivePayment = async () => {
    const amount = round2(payAmount);
    if (!selected || amount <= 0 || busy) return;
    const debt = currentDebt(selected.id);
    if (amount > debt) {
      alert(`المبلغ (${formatMoney(amount, currency)}) أكبر من الدين المستحق (${formatMoney(Math.max(0, debt), currency)}).`);
      return;
    }
    setBusy(true);
    const { error } = await supabase.from('payments').insert({
      direction: 'in',
      customer_id: selected.id,
      amount,
      method: payAccountId ? 'تحويل' : 'كاش',
      transfer_account_id: payAccountId || null,
      user_id: user?.id ?? null,
      notes: 'تحصيل دين',
    });
    setBusy(false);
    if (error) {
      alert('تعذر حفظ الدفعة، حاول مرة أخرى.');
      return;
    }
    setPayOpen(false);
    setPayAmount(0);
    setPayAccountId('');
    load();
  };

  const reviewRequest = async (req: PaymentRequest & { customers?: { name: string } }, approve: boolean) => {
    if (busy) return;
    if (!approve && !confirm('رفض هذا الطلب؟ لن يُخصم المبلغ من دين الزبون.')) return;
    const amount = round2(req.amount);
    if (approve) {
      const debt = currentDebt(req.customer_id);
      if (amount > debt && !confirm(`مبلغ الطلب (${formatMoney(amount, currency)}) أكبر من الدين الحالي (${formatMoney(Math.max(0, debt), currency)}). متابعة؟`)) return;
    }
    setBusy(true);
    // حجز الطلب بشكل ذري: لا ينجح إلا إذا كان لا يزال بانتظار المراجعة (يمنع الموافقة المكررة)
    const { data: claimed } = await supabase
      .from('payment_requests')
      .update({ status: approve ? 'approved' : 'rejected', reviewed_at: new Date().toISOString() })
      .eq('id', req.id)
      .eq('status', 'pending')
      .select('id');
    if (!claimed?.length) {
      setBusy(false);
      alert('تمت مراجعة هذا الطلب مسبقًا.');
      load();
      return;
    }
    if (approve) {
      const { error } = await supabase.from('payments').insert({
        direction: 'in',
        customer_id: req.customer_id,
        amount,
        method: 'سداد إلكتروني',
        transfer_account_id: req.transfer_account_id,
        user_id: user?.id ?? null,
        payment_request_id: req.id,
        notes: `موافقة على طلب سداد من الزبون${req.customers?.name ? ` ${req.customers.name}` : ''}`,
      });
      if (error) {
        // تراجع: أعد الطلب لحالة الانتظار حتى لا يضيع المبلغ
        await supabase.from('payment_requests').update({ status: 'pending', reviewed_at: null }).eq('id', req.id);
        alert('تعذر تسجيل الدفعة، لم يتم قبول الطلب. حاول مرة أخرى.');
      }
    }
    setBusy(false);
    load();
  };

  const addManualDebt = async () => {
    const amount = round2(debtAmount);
    if (!selected || amount <= 0 || busy) return;
    setBusy(true);
    await supabase.from('sales').insert({
      customer_id: selected.id,
      subtotal: amount,
      total: amount,
      paid: 0,
      is_debt: true,
      notes: debtNote || 'دين يدوي',
    });
    setAddDebtOpen(false);
    setDebtAmount(0);
    setDebtNote('');
    setBusy(false);
    load();
  };

  const saveCustomer = async () => {
    if (!custForm.name.trim()) return;
    setBusy(true);
    const payload = {
      name: custForm.name.trim(),
      phone: custForm.phone.trim() || null,
      address: custForm.address.trim() || null,
      debt_limit: Number(custForm.debt_limit) || 0,
    };
    if (editCustomer) {
      await supabase.from('customers').update(payload).eq('id', editCustomer.id);
    } else {
      await supabase.from('customers').insert(payload);
    }
    setNewCustomerOpen(false);
    setBusy(false);
    load();
  };

  const totalDebt = debts.reduce((s, d) => s + Math.max(0, d.totalDebt), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          placeholder="بحث باسم الزبون أو رقمه..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
        />
        <Button
          onClick={() => {
            setEditCustomer(null);
            setCustForm({ name: '', phone: '', address: '', debt_limit: 0 });
            setNewCustomerOpen(true);
          }}
        >
          <Plus size={16} className="inline ml-1" /> زبون جديد
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <p className="text-sm text-slate-500">إجمالي الديون المستحقة</p>
          <p className="text-2xl font-extrabold text-rose-600 mt-1">{formatMoney(totalDebt, currency)}</p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <p className="text-sm text-slate-500">عدد الزبائن</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-1">{customers.length}</p>
        </div>
      </div>

      {/* Pending payment requests (admin approval) */}
      {requests.filter((r) => r.status === 'pending').length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-5">
          <h3 className="font-bold text-amber-800 text-sm flex items-center gap-2 mb-3">
            <BadgeCheck size={17} /> طلبات سداد بانتظار موافقتك
          </h3>
          <div className="space-y-2">
            {requests
              .filter((r) => r.status === 'pending')
              .map((r) => {
                const cust = customers.find((c) => c.id === (r as unknown as { customer_id: string }).customer_id);
                return (
                  <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white border border-amber-100 px-4 py-3">
                    <div className="flex-1 min-w-40">
                      <p className="font-bold text-slate-800 text-sm">{cust?.name ?? 'زبون'}</p>
                      <p className="text-xs text-slate-400">{new Date(r.created_at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}</p>
                    </div>
                    <span className="text-lg font-extrabold text-emerald-700">{formatMoney(r.amount, currency)}</span>
                    <div className="flex gap-2">
                      <Button onClick={() => reviewRequest(r as PaymentRequest & { customers?: { name: string } }, true)} disabled={busy}>
                        <BadgeCheck size={15} className="inline ml-1" /> موافقة وخصم
                      </Button>
                      <Button variant="danger" onClick={() => reviewRequest(r as PaymentRequest & { customers?: { name: string } }, false)} disabled={busy}>
                        <XCircle size={15} className="inline ml-1" /> رفض
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {filtered.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map(({ customer, totalDebt: debt }) => (
            <div
              key={customer.id}
              className="rounded-2xl bg-white border border-slate-100 shadow-sm p-5 hover:shadow-md transition-all cursor-pointer"
              onClick={() => setSelected(customer)}
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="font-bold text-slate-800">{customer.name}</p>
                  {customer.phone && (
                    <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1" dir="ltr">
                      <Phone size={11} /> {customer.phone}
                    </p>
                  )}
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold ${debt > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}>
                  {debt > 0 ? formatMoney(debt, currency) : 'لا يوجد دين'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyState icon={<Users size={28} />} title="لا يوجد زبائن" hint="أضف زبونًا جديدًا للبدء" />
      )}

      {/* Customer details modal */}
      <Modal open={!!selected} onClose={() => setSelected(null)} title={`حساب: ${selected?.name ?? ''}`} wide>
        {selected && (
          <div className="space-y-5">
            <div className="rounded-xl bg-rose-50 border border-rose-100 px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-slate-600">الدين المستحق حاليًا</span>
              <span className="text-xl font-extrabold text-rose-600">{formatMoney(Math.max(0, currentDebt(selected.id)), currency)}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Button
                variant="primary"
                onClick={() => { setPayAmount(0); setPayAccountId(''); setPayOpen(true); }}
              >
                <HandCoins size={16} className="inline ml-1" /> تحصيل دفعة
              </Button>
              <Button variant="outline" onClick={() => { setDebtAmount(0); setAddDebtOpen(true); }}>
                <Plus size={16} className="inline ml-1" /> إضافة دين
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setEditCustomer(selected);
                  setCustForm({
                    name: selected.name,
                    phone: selected.phone ?? '',
                    address: selected.address ?? '',
                    debt_limit: selected.debt_limit,
                  });
                  setNewCustomerOpen(true);
                }}
              >
                تعديل البيانات
              </Button>
            </div>

            <div>
              <h4 className="font-bold text-slate-700 mb-2 text-sm">فواتير الزبون الأخيرة</h4>
              <div className="space-y-2">
                {customerSales(selected.id).map((s) => (
                  <div key={s.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
                    <span className="flex items-center gap-2 text-slate-600">
                      <Receipt size={15} /> فاتورة #{s.invoice_no}
                      {s.is_debt && <span className="text-amber-600 text-xs font-bold">(دين)</span>}
                    </span>
                    <span className="font-bold text-slate-800">{formatMoney(s.total, currency)}</span>
                  </div>
                ))}
                {!customerSales(selected.id).length && <p className="text-sm text-slate-400">لا توجد فواتير</p>}
              </div>
            </div>

            <div>
              <h4 className="font-bold text-slate-700 mb-2 text-sm">المدفوعات المستلمة</h4>
              <div className="space-y-2">
                {customerPayments(selected.id).map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-xl bg-emerald-50/60 px-4 py-3 text-sm">
                    <span className="text-slate-600">{new Date(p.created_at).toLocaleDateString('ar-EG')}</span>
                    <span className="font-bold text-emerald-700">{formatMoney(p.amount, currency)}</span>
                  </div>
                ))}
                {!customerPayments(selected.id).length && <p className="text-sm text-slate-400">لا توجد مدفوعات</p>}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Payment modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="تحصيل دفعة">
        <div className="space-y-4">
          <Field label="المبلغ المستلم">
            <input type="number" min={0} step="any" max={selected ? Math.max(0, currentDebt(selected.id)) : undefined} value={payAmount || ''} onChange={(e) => setPayAmount(Number(e.target.value))} className={inputClass} />
            {selected && <span className="block text-xs text-slate-400 mt-1">الحد الأقصى: {formatMoney(Math.max(0, currentDebt(selected.id)), currency)}</span>}
          </Field>
          {transferAccounts.length > 0 && (
            <Field label="حساب التحويل (اختياري — إذا كان التحصيل تحويلًا)">
              <select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)} className={inputClass}>
                <option value="">— كاش / بدون —</option>
                {transferAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </Field>
          )}
          <Button className="w-full" onClick={receivePayment} disabled={busy || payAmount <= 0}>
            {busy ? 'جارٍ الحفظ...' : 'تأكيد التحصيل'}
          </Button>
        </div>
      </Modal>

      {/* Manual debt modal */}
      <Modal open={addDebtOpen} onClose={() => setAddDebtOpen(false)} title="إضافة دين للزبون">
        <div className="space-y-4">
          <Field label="المبلغ">
            <input type="number" min={0} step="any" value={debtAmount || ''} onChange={(e) => setDebtAmount(Number(e.target.value))} className={inputClass} />
          </Field>
          <Field label="ملاحظة">
            <input value={debtNote} onChange={(e) => setDebtNote(e.target.value)} className={inputClass} />
          </Field>
          <Button className="w-full" onClick={addManualDebt} disabled={busy || debtAmount <= 0}>حفظ الدين</Button>
        </div>
      </Modal>

      {/* Customer add/edit modal */}
      <Modal open={newCustomerOpen} onClose={() => setNewCustomerOpen(false)} title={editCustomer ? 'تعديل بيانات الزبون' : 'زبون جديد'}>
        <div className="space-y-4">
          <Field label="الاسم *">
            <input value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="الهاتف">
            <input dir="ltr" value={custForm.phone} onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })} className={inputClass} />
          </Field>
          <Field label="العنوان">
            <input value={custForm.address} onChange={(e) => setCustForm({ ...custForm, address: e.target.value })} className={inputClass} />
          </Field>
          <Field label="حد الدين الأقصى">
            <input type="number" min={0} value={custForm.debt_limit} onChange={(e) => setCustForm({ ...custForm, debt_limit: Number(e.target.value) })} className={inputClass} />
          </Field>
          <Button className="w-full" onClick={saveCustomer} disabled={busy}>حفظ</Button>
        </div>
      </Modal>
    </div>
  );
}
