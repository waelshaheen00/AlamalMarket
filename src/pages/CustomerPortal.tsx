import { useCallback, useEffect, useMemo, useState } from 'react';
import { HandCoins, LogOut, CheckCircle2, XCircle, Clock, FileText, ChevronDown } from 'lucide-react';
import { supabase, formatMoney, customerBalance, round2, type Customer, type Sale, type SaleItem, type Payment, type PaymentRequest, type TransferAccount } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button, EmptyState } from '@/components/ui';

export default function CustomerPortal({ customer, onLogout }: { customer: Customer; onLogout: () => void }) {
  const { settings, transferAccounts } = useApp();
  const [sales, setSales] = useState<Sale[]>([]);
  const [items, setItems] = useState<SaleItem[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [payOpen, setPayOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState('');
  const [accountId, setAccountId] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const currency = settings?.currency ?? '₪';

  const load = useCallback(async () => {
    const [s, p, r] = await Promise.all([
      supabase.from('sales').select('*').eq('customer_id', customer.id).order('created_at', { ascending: false }),
      supabase.from('payments').select('*').eq('customer_id', customer.id).eq('direction', 'in'),
      supabase.from('payment_requests').select('*').eq('customer_id', customer.id).order('created_at', { ascending: false }),
    ]);
    setSales(s.data ?? []);
    setPayments(p.data ?? []);
    setRequests(r.data ?? []);
    if (s.data?.length) {
      const { data: its } = await supabase.from('sale_items').select('*').in('sale_id', s.data.map((x) => x.id));
      setItems(its ?? []);
    } else {
      setItems([]);
    }
  }, [customer.id]);

  useEffect(() => {
    load();
  }, [load]);

  const debtInfo = useMemo(() => customerBalance(customer.id, sales, payments), [customer.id, sales, payments]);
  const pendingTotal = useMemo(
    () => round2(requests.filter((r) => r.status === 'pending').reduce((s, r) => s + r.amount, 0)),
    [requests],
  );
  // أقصى مبلغ يمكن طلب سداده = الدين − الطلبات المعلقة
  const maxRequest = Math.max(0, round2(debtInfo.debt - pendingTotal));

  const submitPayment = async () => {
    const value = round2(amount);
    if (value <= 0 || busy) return;
    if (value > maxRequest) {
      setError(`المبلغ أكبر من المتاح للسداد (${formatMoney(maxRequest, currency)}).`);
      return;
    }
    setError(null);
    setBusy(true);
    const { error: err } = await supabase.from('payment_requests').insert({
      customer_id: customer.id,
      amount: value,
      note: note.trim() || null,
      transfer_account_id: accountId || null,
    });
    setBusy(false);
    if (err) {
      setError('تعذر إرسال الطلب، حاول مرة أخرى.');
      return;
    }
    setPayOpen(false);
    setAmount(0);
    setNote('');
    setAccountId('');
    setSent(true);
    setTimeout(() => setSent(false), 4000);
    load();
  };

  const saleItems = useCallback((saleId: string) => items.filter((i) => i.sale_id === saleId), [items]);

  return (
    <div className="min-h-screen bg-slate-50" dir="rtl">
      <header className="bg-emerald-950 text-white px-4 py-4 sticky top-0 z-40 flex items-center justify-between">
        <div className="flex items-center gap-3 min-w-0">
          {settings?.logo_url && <img src={settings.logo_url} alt="logo" className="w-10 h-10 rounded-xl object-cover" />}
          <div className="min-w-0">
            <p className="font-bold truncate">{settings?.store_name}</p>
            <p className="text-xs text-emerald-300">أهلاً، {customer.name}</p>
          </div>
        </div>
        <button onClick={onLogout} className="p-2 rounded-lg hover:bg-emerald-900 transition">
          <LogOut size={20} />
        </button>
      </header>

      <main className="max-w-2xl mx-auto p-4 space-y-4 pb-24">
        {/* Debt summary */}
        <div className="rounded-3xl bg-gradient-to-l from-emerald-700 to-teal-600 text-white p-6 shadow-lg shadow-emerald-600/20">
          <p className="text-emerald-100 text-sm">إجمالي الدين المستحق عليك</p>
          <p className="text-4xl font-extrabold mt-2">{formatMoney(Math.max(0, debtInfo.debt), currency)}</p>
          <p className="text-emerald-100 text-xs mt-3">إجمالي ما تم سداده: {formatMoney(debtInfo.paid, currency)}</p>
          {pendingTotal > 0 && <p className="text-emerald-100 text-xs mt-1">طلبات سداد بانتظار الموافقة: {formatMoney(pendingTotal, currency)}</p>}
        </div>

        {sent && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 text-sm flex items-center gap-2">
            <CheckCircle2 size={17} /> تم إرسال طلب السداد، سيتم خصمه من دينك بعد موافقة الإدارة.
          </div>
        )}

        <Button className="w-full !py-4 text-base" onClick={() => { setAmount(0); setSent(false); setError(null); setPayOpen(true); }} disabled={maxRequest <= 0}>
          <HandCoins size={20} className="inline ml-1" /> إرسال طلب سداد
        </Button>

        {/* My payment requests */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="font-bold text-slate-800 text-sm mb-3">طلبات السداد الخاصة بي</h3>
          <div className="space-y-2">
            {requests.slice(0, 6).map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-2.5 text-sm">
                <span className="text-slate-500 text-xs">{new Date(r.created_at).toLocaleDateString('ar-EG')}</span>
                <span className={`flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-full ${
                  r.status === 'approved' ? 'bg-emerald-50 text-emerald-700' : r.status === 'rejected' ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-700'
                }`}>
                  {r.status === 'approved' ? <CheckCircle2 size={12} /> : r.status === 'rejected' ? <XCircle size={12} /> : <Clock size={12} />}
                  {r.status === 'approved' ? 'تمت الموافقة' : r.status === 'rejected' ? 'مرفوض' : 'بالانتظار'}
                </span>
                <span className="font-bold text-slate-800">{formatMoney(r.amount, currency)}</span>
              </div>
            ))}
            {!requests.length && <p className="text-sm text-slate-400 text-center py-3">لا توجد طلبات سداد بعد</p>}
          </div>
        </div>

        {/* Invoices */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5">
          <h3 className="font-bold text-slate-800 text-sm mb-3">فواتيري</h3>
          <div className="space-y-2">
            {sales.map((s) => {
              const its = saleItems(s.id);
              const isOpen = expanded === s.id;
              return (
                <div key={s.id} className="rounded-xl border border-slate-100 overflow-hidden">
                  <button
                    onClick={() => setExpanded(isOpen ? null : s.id)}
                    className="w-full flex items-center justify-between px-4 py-3 hover:bg-slate-50 transition text-sm"
                  >
                    <span className="flex items-center gap-2 text-slate-600">
                      <FileText size={15} />
                      <span className="font-mono text-xs">#{s.invoice_no}</span>
                      <span className="text-xs text-slate-400">{new Date(s.created_at).toLocaleDateString('ar-EG')}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs font-bold ${s.is_debt ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
                        {s.is_debt ? 'دين' : 'مدفوعة'}
                      </span>
                      <span className="font-bold text-slate-800">{formatMoney(s.total, currency)}</span>
                      <ChevronDown size={15} className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </span>
                  </button>
                  {isOpen && (
                    <div className="bg-slate-50 px-4 py-3 border-t border-slate-100">
                      {its.length ? (
                        <table className="w-full text-xs">
                          <tbody className="divide-y divide-slate-100">
                            {its.map((it) => (
                              <tr key={it.id}>
                                <td className="py-1.5 text-slate-700 font-semibold">{it.product_name}</td>
                                <td className="py-1.5 text-center text-slate-500">× {it.quantity}</td>
                                <td className="py-1.5 text-left font-bold text-slate-700">{formatMoney(it.total, currency)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="text-xs text-slate-400">لا توجد تفاصيل مسجلة</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {!sales.length && <EmptyState icon={<FileText size={24} />} title="لا توجد فواتير" />}
          </div>
        </div>
      </main>

      {/* Payment request modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="إرسال طلب سداد">
        <div className="space-y-4">
          <Field label="المبلغ المسدد">
            <input type="number" min={0} step="any" max={maxRequest} value={amount || ''} onChange={(e) => setAmount(Number(e.target.value))} className={inputClass} autoFocus />
          </Field>
          {transferAccounts.length > 0 && (
            <Field label="حساب التحويل (إذا السداد تحويل)">
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={inputClass}>
                <option value="">— اختر —</option>
                {transferAccounts.map((a: TransferAccount) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </Field>
          )}
          <Field label="ملاحظة (اختياري)">
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} placeholder="مثال: حوّلت المبلغ على حساب بنك فلسطين" />
          </Field>
          <p className="text-xs text-slate-400">الحد الأقصى للسداد: {formatMoney(maxRequest, currency)}</p>
          {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}
          <p className="text-xs text-slate-400">لن يُخصم المبلغ من دينك إلا بعد موافقة إدارة السوبر ماركت.</p>
          <Button className="w-full" onClick={submitPayment} disabled={busy || amount <= 0}>
            {busy ? 'جارٍ الإرسال...' : 'إرسال الطلب'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
