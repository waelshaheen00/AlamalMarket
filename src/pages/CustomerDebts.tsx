import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users,
  HandCoins,
  Plus,
  Receipt,
  Phone,
  BadgeCheck,
  XCircle,
  Pencil,
  Trash2,
  EyeOff,
  Eye,
} from 'lucide-react';
import {
  supabase,
  formatMoney,
  customerBalance,
  round2,
  type Customer,
  type Sale,
  type Payment,
  type PaymentRequest,
} from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button, EmptyState } from '@/components/ui';

type CustomerDebt = {
  customer: Customer;
  totalDebt: number;
  saleCount: number;
};

const HIDDEN_CUSTOMERS_KEY = 'alamal_hidden_debt_customers_v1';

export default function CustomerDebts() {
  const { settings, user, transferAccounts } = useApp();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Customer | null>(null);

  // Hidden customers state (persisted locally so hidden accounts can be restored anytime)
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(HIDDEN_CUSTOMERS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [showHidden, setShowHidden] = useState(false);

  // Pagination states
  const pageSize = 9;
  const detailPageSize = 8;
  const [customersPage, setCustomersPage] = useState(1);
  const [invoicesPage, setInvoicesPage] = useState(1);
  const [paymentsPage, setPaymentsPage] = useState(1);

  // Modals & action states
  const [payOpen, setPayOpen] = useState(false);
  const [addDebtOpen, setAddDebtOpen] = useState(false);
  const [payAmount, setPayAmount] = useState(0);
  const [payAccountId, setPayAccountId] = useState('');
  const [debtAmount, setDebtAmount] = useState(0);
  const [debtNote, setDebtNote] = useState('');
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [custForm, setCustForm] = useState({ name: '', phone: '', address: '', debt_limit: 0 });
  const [editCustomer, setEditCustomer] = useState<Customer | null>(null);

  // Edit sale & payment states
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [saleForm, setSaleForm] = useState({
    total: 0,
    paid: 0,
    is_debt: true,
    notes: '',
  });

  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: 0,
    method: 'كاش',
    notes: '',
  });

  const [busy, setBusy] = useState(false);

  const currency = settings?.currency ?? '₪';

  useEffect(() => {
    try {
      localStorage.setItem(HIDDEN_CUSTOMERS_KEY, JSON.stringify(hiddenIds));
    } catch {
      // تجاهل أخطاء التخزين المحلي
    }
  }, [hiddenIds]);

  const toggleHideCustomer = (customerId: string) => {
    setHiddenIds((prev) =>
      prev.includes(customerId) ? prev.filter((id) => id !== customerId) : [...prev, customerId],
    );
  };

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

  // Reset pagination when search or hidden filter changes
  useEffect(() => {
    setCustomersPage(1);
  }, [search, showHidden]);

  // Reset detail pages when selecting another customer
  useEffect(() => {
    setInvoicesPage(1);
    setPaymentsPage(1);
  }, [selected?.id]);

  const debts = useMemo<CustomerDebt[]>(() => {
    return customers
      .map((customer) => {
        const saleCount = sales.filter((x) => x.customer_id === customer.id && x.is_debt).length;
        const { debt } = customerBalance(customer.id, sales, payments);
        return { customer, totalDebt: debt, saleCount };
      })
      .sort((a, b) => b.totalDebt - a.totalDebt);
  }, [customers, sales, payments]);

  const hiddenCount = useMemo(
    () => debts.filter((d) => hiddenIds.includes(d.customer.id)).length,
    [debts, hiddenIds],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return debts.filter((d) => {
      const isHidden = hiddenIds.includes(d.customer.id);
      if (showHidden ? !isHidden : isHidden) return false;
      if (!q) return true;
      return d.customer.name.toLowerCase().includes(q) || (d.customer.phone ?? '').includes(q);
    });
  }, [debts, search, hiddenIds, showHidden]);

  const totalCustomerPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paginatedCustomers = useMemo(() => {
    const safePage = Math.min(customersPage, totalCustomerPages);
    return filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  }, [filtered, customersPage, totalCustomerPages]);

  const allCustomerSales = useCallback(
    (id: string) => sales.filter((s) => s.customer_id === id),
    [sales],
  );

  const allCustomerPayments = useCallback(
    (id: string) => payments.filter((p) => p.customer_id === id),
    [payments],
  );

  const currentDebt = (id: string) => customerBalance(id, sales, payments).debt;

  const receivePayment = async () => {
    const amount = round2(payAmount);
    if (!selected || amount <= 0 || busy) return;
    const debt = currentDebt(selected.id);
    if (amount > debt) {
      alert(
        `المبلغ (${formatMoney(amount, currency)}) أكبر من الدين المستحق (${formatMoney(Math.max(0, debt), currency)}).`,
      );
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

  const reviewRequest = async (
    req: PaymentRequest & { customers?: { name: string } },
    approve: boolean,
  ) => {
    if (busy) return;
    if (!approve && !confirm('رفض هذا الطلب؟ لن يُخصم المبلغ من دين الزبون.')) return;
    const amount = round2(req.amount);
    if (approve) {
      const debt = currentDebt(req.customer_id);
      if (
        amount > debt &&
        !confirm(
          `مبلغ الطلب (${formatMoney(amount, currency)}) أكبر من الدين الحالي (${formatMoney(Math.max(0, debt), currency)}). متابعة؟`,
        )
      ) {
        return;
      }
    }
    setBusy(true);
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
        await supabase
          .from('payment_requests')
          .update({ status: 'pending', reviewed_at: null })
          .eq('id', req.id);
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
    const { error } = await supabase.from('sales').insert({
      customer_id: selected.id,
      subtotal: amount,
      total: amount,
      paid: 0,
      is_debt: true,
      notes: debtNote || 'دين يدوي',
    });
    setBusy(false);
    if (error) {
      alert('تعذر إضافة الدين: ' + error.message);
      return;
    }
    setAddDebtOpen(false);
    setDebtAmount(0);
    setDebtNote('');
    load();
  };

  const openEditSale = (s: Sale) => {
    setEditingSale(s);
    setSaleForm({
      total: Number(s.total) || 0,
      paid: Number(s.paid) || 0,
      is_debt: Boolean(s.is_debt),
      notes: s.notes ?? '',
    });
  };

  const saveSaleEdit = async () => {
    if (!editingSale || busy) return;
    const cleanTotal = round2(saleForm.total);
    const cleanPaid = round2(saleForm.paid);
    if (cleanTotal < 0 || cleanPaid < 0) {
      alert('القيم المالية لا يمكن أن تكون سالبة.');
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from('sales')
      .update({
        subtotal: cleanTotal,
        total: cleanTotal,
        paid: cleanPaid,
        is_debt: saleForm.is_debt,
        notes: saleForm.notes.trim() || null,
      })
      .eq('id', editingSale.id);
    setBusy(false);
    if (error) {
      alert('تعذر تعديل الفاتورة: ' + error.message);
      return;
    }
    setEditingSale(null);
    load();
  };

  const deleteSale = async (s: Sale) => {
    if (busy) return;
    if (!confirm(`هل أنت متأكد من حذف الفاتورة #${s.invoice_no}؟ سيتم تحديث رصيد الزبون تلقائيًا.`)) return;
    setBusy(true);
    const { error } = await supabase.from('sales').delete().eq('id', s.id);
    setBusy(false);
    if (error) {
      alert('تعذر حذف الفاتورة: ' + error.message);
      return;
    }
    load();
  };

  const openEditPayment = (p: Payment) => {
    setEditingPayment(p);
    setPaymentForm({
      amount: Number(p.amount) || 0,
      method: p.method ?? 'كاش',
      notes: p.notes ?? '',
    });
  };

  const savePaymentEdit = async () => {
    if (!editingPayment || busy) return;
    const cleanAmount = round2(paymentForm.amount);
    if (cleanAmount <= 0) {
      alert('يجب أن يكون مبلغ السداد أكبر من صفر.');
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from('payments')
      .update({
        amount: cleanAmount,
        method: paymentForm.method.trim() || null,
        notes: paymentForm.notes.trim() || null,
      })
      .eq('id', editingPayment.id);
    setBusy(false);
    if (error) {
      alert('تعذر تعديل السداد: ' + error.message);
      return;
    }
    setEditingPayment(null);
    load();
  };

  const deletePayment = async (p: Payment) => {
    if (busy) return;
    if (!confirm(`هل أنت متأكد من حذف دفعة السداد بقيمة ${formatMoney(p.amount, currency)}؟`)) return;
    setBusy(true);
    const { error } = await supabase.from('payments').delete().eq('id', p.id);
    setBusy(false);
    if (error) {
      alert('تعذر حذف السداد: ' + error.message);
      return;
    }
    load();
  };

  const deleteCustomer = async (customer: Customer) => {
    if (busy) return;
    const debt = currentDebt(customer.id);
    const msg =
      debt > 0
        ? `حذف حساب "${customer.name}" بالكامل؟ عليه دين حالي بقيمة ${formatMoney(debt, currency)}، وسيتم حذف فواتيره ودفعاته وطلبات السداد نهائيًا.`
        : `حذف حساب "${customer.name}" بالكامل مع فواتيره ودفعاته؟`;
    if (!confirm(msg)) return;

    setBusy(true);
    const steps = [
      supabase.from('payment_requests').delete().eq('customer_id', customer.id),
      supabase.from('payments').delete().eq('customer_id', customer.id),
      supabase.from('sales').delete().eq('customer_id', customer.id),
    ];
    for (const req of steps) {
      const { error } = await req;
      if (error) {
        setBusy(false);
        alert('تعذر حذف السجلات المرتبطة: ' + error.message);
        return;
      }
    }

    const { error } = await supabase.from('customers').delete().eq('id', customer.id);
    setBusy(false);
    if (error) {
      alert('تعذر حذف الزبون: ' + error.message);
      return;
    }

    setHiddenIds((prev) => prev.filter((id) => id !== customer.id));
    if (selected?.id === customer.id) setSelected(null);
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

  const totalDebt = debts
    .filter((d) => !hiddenIds.includes(d.customer.id))
    .reduce((s, d) => s + Math.max(0, d.totalDebt), 0);

  const selectedSales = selected ? allCustomerSales(selected.id) : [];
  const totalInvoicePages = Math.max(1, Math.ceil(selectedSales.length / detailPageSize));
  const safeInvoicesPage = Math.min(invoicesPage, totalInvoicePages);
  const paginatedSales = selectedSales.slice(
    (safeInvoicesPage - 1) * detailPageSize,
    safeInvoicesPage * detailPageSize,
  );

  const selectedPayments = selected ? allCustomerPayments(selected.id) : [];
  const totalPaymentPages = Math.max(1, Math.ceil(selectedPayments.length / detailPageSize));
  const safePaymentsPage = Math.min(paymentsPage, totalPaymentPages);
  const paginatedPayments = selectedPayments.slice(
    (safePaymentsPage - 1) * detailPageSize,
    safePaymentsPage * detailPageSize,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <input
          placeholder={showHidden ? 'بحث في الحسابات المخفية...' : 'بحث باسم الزبون أو رقمه...'}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
        />
        <Button
          variant={showHidden ? 'primary' : 'outline'}
          onClick={() => setShowHidden((prev) => !prev)}
        >
          {showHidden ? (
            <>
              <Eye size={16} className="inline ml-1" /> عرض النشطين
            </>
          ) : (
            <>
              <EyeOff size={16} className="inline ml-1" /> المخفيون ({hiddenCount})
            </>
          )}
        </Button>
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
          <p className="text-2xl font-extrabold text-rose-600 mt-1">
            {formatMoney(totalDebt, currency)}
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-100 p-5 shadow-sm">
          <p className="text-sm text-slate-500">عدد الزبائن</p>
          <p className="text-2xl font-extrabold text-slate-800 mt-1">
            {customers.length - hiddenCount}
            {hiddenCount > 0 && (
              <span className="text-xs font-normal text-slate-400 mr-2">({hiddenCount} مخفي)</span>
            )}
          </p>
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
                const cust = customers.find(
                  (c) => c.id === (r as unknown as { customer_id: string }).customer_id,
                );
                return (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl bg-white border border-amber-100 px-4 py-3"
                  >
                    <div className="flex-1 min-w-40">
                      <p className="font-bold text-slate-800 text-sm">{cust?.name ?? 'زبون'}</p>
                      <p className="text-xs text-slate-400">
                        {new Date(r.created_at).toLocaleString('ar-EG', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </p>
                    </div>
                    <span className="text-lg font-extrabold text-emerald-700">
                      {formatMoney(r.amount, currency)}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        onClick={() =>
                          reviewRequest(r as PaymentRequest & { customers?: { name: string } }, true)
                        }
                        disabled={busy}
                      >
                        <BadgeCheck size={15} className="inline ml-1" /> موافقة وخصم
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() =>
                          reviewRequest(r as PaymentRequest & { customers?: { name: string } }, false)
                        }
                        disabled={busy}
                      >
                        <XCircle size={15} className="inline ml-1" /> رفض
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {paginatedCustomers.length ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {paginatedCustomers.map(({ customer, totalDebt: debt }) => {
              const isHidden = hiddenIds.includes(customer.id);
              return (
                <div
                  key={customer.id}
                  className="rounded-2xl bg-white border border-slate-100 shadow-sm p-5 hover:shadow-md transition-all cursor-pointer"
                  onClick={() => setSelected(customer)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-800">{customer.name}</p>
                      {customer.phone && (
                        <p
                          className="text-xs text-slate-400 mt-0.5 flex items-center gap-1"
                          dir="ltr"
                        >
                          <Phone size={11} /> {customer.phone}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold ${
                          debt > 0 ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {debt > 0 ? formatMoney(debt, currency) : 'لا يوجد دين'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleHideCustomer(customer.id);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                        title={isHidden ? 'إظهار الحساب' : 'إخفاء الحساب'}
                      >
                        {isHidden ? <Eye size={15} /> : <EyeOff size={15} />}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {totalCustomerPages > 1 && (
            <div className="flex items-center justify-between rounded-xl bg-white border border-slate-100 px-4 py-2.5 text-sm">
              <Button
                variant="outline"
                disabled={customersPage <= 1}
                onClick={() => setCustomersPage((p) => Math.max(1, p - 1))}
              >
                السابق
              </Button>
              <span className="text-slate-600 font-medium">
                صفحة {customersPage} من {totalCustomerPages}
              </span>
              <Button
                variant="outline"
                disabled={customersPage >= totalCustomerPages}
                onClick={() => setCustomersPage((p) => Math.min(totalCustomerPages, p + 1))}
              >
                التالي
              </Button>
            </div>
          )}
        </>
      ) : (
        <EmptyState
          icon={<Users size={28} />}
          title={showHidden ? 'لا توجد حسابات مخفية' : 'لا يوجد زبائن'}
          hint={showHidden ? 'يمكنك إخفاء أي حساب من زر العين على بطاقته' : 'أضف زبونًا جديدًا للبدء'}
        />
      )}

      {/* Customer details modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={`حساب: ${selected?.name ?? ''}`}
        wide
      >
        {selected && (
          <div className="space-y-5">
            <div className="rounded-xl bg-rose-50 border border-rose-100 px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-slate-600">الدين المستحق حاليًا</span>
              <span className="text-xl font-extrabold text-rose-600">
                {formatMoney(Math.max(0, currentDebt(selected.id)), currency)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Button
                variant="primary"
                onClick={() => {
                  setPayAmount(0);
                  setPayAccountId('');
                  setPayOpen(true);
                }}
              >
                <HandCoins size={16} className="inline ml-1" /> تحصيل دفعة
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setDebtAmount(0);
                  setDebtNote('');
                  setAddDebtOpen(true);
                }}
              >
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
              <Button
                variant="outline"
                onClick={() => {
                  toggleHideCustomer(selected.id);
                  setSelected(null);
                }}
              >
                {hiddenIds.includes(selected.id) ? (
                  <>
                    <Eye size={16} className="inline ml-1" /> إظهار الحساب
                  </>
                ) : (
                  <>
                    <EyeOff size={16} className="inline ml-1" /> إخفاء الحساب
                  </>
                )}
              </Button>
            </div>

            <div className="flex justify-end">
              <Button
                variant="danger"
                disabled={busy}
                onClick={() => deleteCustomer(selected)}
              >
                <Trash2 size={16} className="inline ml-1" /> حذف الحساب بالكامل
              </Button>
            </div>

            {/* Invoices section with edit, delete, and pagination */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-bold text-slate-700 text-sm">
                  فواتير الزبون ({selectedSales.length})
                </h4>
              </div>
              <div className="space-y-2">
                {paginatedSales.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-3 text-sm"
                  >
                    <div className="space-y-0.5">
                      <span className="flex items-center gap-2 text-slate-700 font-medium">
                        <Receipt size={15} /> فاتورة #{s.invoice_no}
                        {s.is_debt && (
                          <span className="text-amber-600 text-xs font-bold">(دين)</span>
                        )}
                      </span>
                      {s.notes && <p className="text-xs text-slate-400">{s.notes}</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-left">
                        <p className="font-bold text-slate-800">
                          {formatMoney(s.total, currency)}
                        </p>
                        {Number(s.paid) > 0 && (
                          <p className="text-xs text-emerald-700">
                            مدفوع: {formatMoney(s.paid, currency)}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditSale(s)}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-200/70"
                        title="تعديل الفاتورة"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSale(s)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100"
                        title="حذف الفاتورة"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
                {!selectedSales.length && (
                  <p className="text-sm text-slate-400">لا توجد فواتير</p>
                )}
              </div>

              {totalInvoicePages > 1 && (
                <div className="flex items-center justify-between mt-2.5 text-xs text-slate-600">
                  <Button
                    variant="outline"
                    disabled={safeInvoicesPage <= 1}
                    onClick={() => setInvoicesPage((p) => Math.max(1, p - 1))}
                  >
                    السابق
                  </Button>
                  <span>
                    صفحة {safeInvoicesPage} من {totalInvoicePages}
                  </span>
                  <Button
                    variant="outline"
                    disabled={safeInvoicesPage >= totalInvoicePages}
                    onClick={() => setInvoicesPage((p) => Math.min(totalInvoicePages, p + 1))}
                  >
                    التالي
                  </Button>
                </div>
              )}
            </div>

            {/* Payments section with edit, delete, and pagination */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-bold text-slate-700 text-sm">
                  المدفوعات المستلمة ({selectedPayments.length})
                </h4>
              </div>
              <div className="space-y-2">
                {paginatedPayments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50/60 px-4 py-3 text-sm"
                  >
                    <div className="space-y-0.5">
                      <p className="text-slate-700 font-medium">
                        {new Date(p.created_at).toLocaleDateString('ar-EG')}
                        {p.method ? ` — ${p.method}` : ''}
                      </p>
                      {p.notes && <p className="text-xs text-slate-500">{p.notes}</p>}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-emerald-700">
                        {formatMoney(p.amount, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditPayment(p)}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-emerald-100"
                        title="تعديل السداد"
                      >
                        <Pencil size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => deletePayment(p)}
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-100"
                        title="حذف السداد"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                ))}
                {!selectedPayments.length && (
                  <p className="text-sm text-slate-400">لا توجد مدفوعات</p>
                )}
              </div>

              {totalPaymentPages > 1 && (
                <div className="flex items-center justify-between mt-2.5 text-xs text-slate-600">
                  <Button
                    variant="outline"
                    disabled={safePaymentsPage <= 1}
                    onClick={() => setPaymentsPage((p) => Math.max(1, p - 1))}
                  >
                    السابق
                  </Button>
                  <span>
                    صفحة {safePaymentsPage} من {totalPaymentPages}
                  </span>
                  <Button
                    variant="outline"
                    disabled={safePaymentsPage >= totalPaymentPages}
                    onClick={() => setPaymentsPage((p) => Math.min(totalPaymentPages, p + 1))}
                  >
                    التالي
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Edit sale modal */}
      <Modal
        open={!!editingSale}
        onClose={() => setEditingSale(null)}
        title={`تعديل الفاتورة #${editingSale?.invoice_no ?? ''}`}
      >
        <div className="space-y-4">
          <Field label="إجمالي الفاتورة">
            <input
              type="number"
              min={0}
              step="any"
              value={saleForm.total}
              onChange={(e) => setSaleForm({ ...saleForm, total: Number(e.target.value) })}
              className={inputClass}
            />
          </Field>
          <Field label="المبلغ المدفوع">
            <input
              type="number"
              min={0}
              step="any"
              value={saleForm.paid}
              onChange={(e) => setSaleForm({ ...saleForm, paid: Number(e.target.value) })}
              className={inputClass}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={saleForm.is_debt}
              onChange={(e) => setSaleForm({ ...saleForm, is_debt: e.target.checked })}
            />
            فاتورة دين (تُحتسب ضمن الرصيد المستحق)
          </label>
          <Field label="ملاحظة">
            <input
              value={saleForm.notes}
              onChange={(e) => setSaleForm({ ...saleForm, notes: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Button className="w-full" onClick={saveSaleEdit} disabled={busy}>
            {busy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
          </Button>
        </div>
      </Modal>

      {/* Edit payment modal */}
      <Modal
        open={!!editingPayment}
        onClose={() => setEditingPayment(null)}
        title="تعديل دفعة السداد"
      >
        <div className="space-y-4">
          <Field label="مبلغ الدفعة">
            <input
              type="number"
              min={0}
              step="any"
              value={paymentForm.amount}
              onChange={(e) => setPaymentForm({ ...paymentForm, amount: Number(e.target.value) })}
              className={inputClass}
            />
          </Field>
          <Field label="طريقة الدفع">
            <input
              value={paymentForm.method}
              onChange={(e) => setPaymentForm({ ...paymentForm, method: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="ملاحظة">
            <input
              value={paymentForm.notes}
              onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Button className="w-full" onClick={savePaymentEdit} disabled={busy}>
            {busy ? 'جارٍ الحفظ...' : 'حفظ التعديلات'}
          </Button>
        </div>
      </Modal>

      {/* Payment modal */}
      <Modal open={payOpen} onClose={() => setPayOpen(false)} title="تحصيل دفعة">
        <div className="space-y-4">
          <Field label="المبلغ المستلم">
            <input
              type="number"
              min={0}
              step="any"
              max={selected ? Math.max(0, currentDebt(selected.id)) : undefined}
              value={payAmount || ''}
              onChange={(e) => setPayAmount(Number(e.target.value))}
              className={inputClass}
            />
            {selected && (
              <span className="block text-xs text-slate-400 mt-1">
                الحد الأقصى: {formatMoney(Math.max(0, currentDebt(selected.id)), currency)}
              </span>
            )}
          </Field>
          {transferAccounts.length > 0 && (
            <Field label="حساب التحويل (اختياري — إذا كان التحصيل تحويلًا)">
              <select
                value={payAccountId}
                onChange={(e) => setPayAccountId(e.target.value)}
                className={inputClass}
              >
                <option value="">— كاش / بدون —</option>
                {transferAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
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
            <input
              type="number"
              min={0}
              step="any"
              value={debtAmount || ''}
              onChange={(e) => setDebtAmount(Number(e.target.value))}
              className={inputClass}
            />
          </Field>
          <Field label="ملاحظة">
            <input
              value={debtNote}
              onChange={(e) => setDebtNote(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Button className="w-full" onClick={addManualDebt} disabled={busy || debtAmount <= 0}>
            حفظ الدين
          </Button>
        </div>
      </Modal>

      {/* Customer add/edit modal */}
      <Modal
        open={newCustomerOpen}
        onClose={() => setNewCustomerOpen(false)}
        title={editCustomer ? 'تعديل بيانات الزبون' : 'زبون جديد'}
      >
        <div className="space-y-4">
          <Field label="الاسم *">
            <input
              value={custForm.name}
              onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="الهاتف">
            <input
              dir="ltr"
              value={custForm.phone}
              onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="العنوان">
            <input
              value={custForm.address}
              onChange={(e) => setCustForm({ ...custForm, address: e.target.value })}
              className={inputClass}
            />
          </Field>
          <Field label="حد الدين الأقصى">
            <input
              type="number"
              min={0}
              value={custForm.debt_limit}
              onChange={(e) => setCustForm({ ...custForm, debt_limit: Number(e.target.value) })}
              className={inputClass}
            />
          </Field>
          <Button className="w-full" onClick={saveCustomer} disabled={busy}>
            حفظ
          </Button>
        </div>
      </Modal>
    </div>
  );
}
