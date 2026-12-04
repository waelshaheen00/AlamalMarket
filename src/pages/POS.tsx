import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine, Trash2, Plus, Minus, CreditCard, UserPlus, CheckCircle2, AlertTriangle, Search, WifiOff, RefreshCw } from 'lucide-react';
import { supabase, formatMoney, type Product, type Customer } from '@/lib/supabase';
import { offlineCache, queueOfflineSale } from '@/lib/offlineSync';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button } from '@/components/ui';

type CartLine = { product: Product; quantity: number };

export default function POS() {
  const { settings, user, paymentMethods, transferAccounts, isOnline, pendingCount, refreshPendingCount, triggerSync } = useApp();
  const [products, setProducts] = useState<Product[]>(() => offlineCache.getProducts());
  const [customers, setCustomers] = useState<Customer[]>(() => offlineCache.getCustomers());
  const [cart, setCart] = useState<CartLine[]>([]);
  const [barcode, setBarcode] = useState('');
  const [search, setSearch] = useState('');
  const [discount, setDiscount] = useState(0);
  const [methodId, setMethodId] = useState<string | null>(null);
  const [transferAccountId, setTransferAccountId] = useState<string>('');
  const [customerId, setCustomerId] = useState<string>('');
  const [isDebt, setIsDebt] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const barcodeRef = useRef<HTMLInputElement>(null);

  const currency = settings?.currency ?? '₪';
  const taxRate = Number(settings?.tax_rate ?? 0);

  const loadProducts = useCallback(async () => {
    if (!navigator.onLine) {
      setProducts(offlineCache.getProducts());
      return;
    }
    const { data } = await supabase.from('products').select('*').order('name');
    if (data) {
      setProducts(data);
      offlineCache.saveProducts(data);
    }
  }, []);

  const loadCustomers = useCallback(async () => {
    if (!navigator.onLine) {
      setCustomers(offlineCache.getCustomers());
      return;
    }
    const { data } = await supabase.from('customers').select('*').order('name');
    if (data) {
      setCustomers(data);
      offlineCache.saveCustomers(data);
    }
  }, []);

  useEffect(() => {
    loadProducts();
    loadCustomers();
  }, [loadProducts, loadCustomers, isOnline]);

  useEffect(() => {
    if (paymentMethods.length && !methodId) {
      const def = paymentMethods.find((m) => m.is_default) ?? paymentMethods[0];
      setMethodId(def.id);
    }
  }, [paymentMethods, methodId]);

  const handleManualSync = async () => {
    setSyncing(true);
    const synced = await triggerSync();
    await loadProducts();
    setSyncing(false);
    if (synced > 0) {
      setSuccess(`تمت مزامنة ${synced} فاتورة مع السحابة بنجاح`);
    }
  };

  const subtotal = useMemo(
    () => cart.reduce((s, l) => s + l.product.sale_price * l.quantity, 0),
    [cart],
  );
  const tax = useMemo(() => ((subtotal - discount) * taxRate) / 100, [subtotal, discount, taxRate]);
  const total = Math.max(0, subtotal - discount + tax);

  const addToCart = useCallback((product: Product) => {
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  }, []);

  const setQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((l) => l.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, quantity: qty } : l)),
    );
  };

  const handleBarcode = (e: React.FormEvent) => {
    e.preventDefault();
    const code = barcode.trim();
    if (!code) return;
    const product = products.find((p) => p.barcode === code);
    if (product) {
      addToCart(product);
      setError(null);
    } else {
      setError(`لم يتم العثور على منتج بالباركود: ${code}`);
    }
    setBarcode('');
    barcodeRef.current?.focus();
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 24);
    return products
      .filter((p) => p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q))
      .slice(0, 24);
  }, [products, search]);

  const addNewCustomer = async () => {
    if (!newCustomerName.trim()) return;
    if (!navigator.onLine) {
      setError('إضافة زبون جديد تتطلب اتصالاً بالإنترنت');
      return;
    }
    const { data, error: err } = await supabase
      .from('customers')
      .insert({ name: newCustomerName.trim(), phone: newCustomerPhone.trim() || null })
      .select()
      .single();
    if (!err && data) {
      const updated = [...customers, data as Customer].sort((a, b) => a.name.localeCompare(b.name, 'ar'));
      setCustomers(updated);
      offlineCache.saveCustomers(updated);
      setCustomerId(data.id);
    }
    setNewCustomerOpen(false);
    setNewCustomerName('');
    setNewCustomerPhone('');
  };

  const saveSaleOffline = () => {
    queueOfflineSale({
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      sale: {
        user_id: user?.id ?? null,
        customer_id: customerId || null,
        payment_method_id: isDebt ? null : methodId,
        transfer_account_id: isDebt ? null : transferAccountId || null,
        subtotal,
        discount,
        tax,
        total,
        paid: isDebt ? 0 : total,
        is_debt: isDebt,
      },
      items: cart.map((l) => ({
        product_id: l.product.id,
        product_name: l.product.name,
        price: l.product.sale_price,
        quantity: l.quantity,
        total: l.product.sale_price * l.quantity,
      })),
    });
    refreshPendingCount();
    setProducts(offlineCache.getProducts());
    setSuccess(`تم حفظ الفاتورة محلياً (بدون إنترنت) بمبلغ ${formatMoney(total, currency)} — ستُرفع تلقائياً عند عودة الاتصال`);
    setCart([]);
    setDiscount(0);
    setIsDebt(false);
    setCustomerId('');
    setTransferAccountId('');
    setCheckoutOpen(false);
    setBusy(false);
  };

  const completeSale = async () => {
    if (!cart.length) return;
    setBusy(true);
    setError(null);

    if (!navigator.onLine) {
      saveSaleOffline();
      return;
    }

    try {
      const { data: sale, error: saleErr } = await supabase
        .from('sales')
        .insert({
          user_id: user?.id ?? null,
          customer_id: customerId || null,
          payment_method_id: isDebt ? null : methodId,
          transfer_account_id: isDebt ? null : transferAccountId || null,
          subtotal,
          discount,
          tax,
          total,
          paid: isDebt ? 0 : total,
          is_debt: isDebt,
        })
        .select()
        .single();

      if (saleErr || !sale) {
        saveSaleOffline();
        return;
      }

      const items = cart.map((l) => ({
        sale_id: sale.id,
        product_id: l.product.id,
        product_name: l.product.name,
        price: l.product.sale_price,
        quantity: l.quantity,
        total: l.product.sale_price * l.quantity,
      }));
      const { error: itemsErr } = await supabase.from('sale_items').insert(items);
      if (itemsErr) {
        setError('تم حفظ الفاتورة لكن حدث خطأ في تفاصيل الأصناف');
        setBusy(false);
        return;
      }

      for (const l of cart) {
        await supabase
          .from('products')
          .update({ stock: l.product.stock - l.quantity })
          .eq('id', l.product.id);
        await supabase.from('stock_movements').insert({
          product_id: l.product.id,
          change: -l.quantity,
          reason: `بيع - فاتورة #${sale.invoice_no}`,
        });
      }

      setSuccess(`تمت عملية البيع بنجاح — فاتورة رقم #${sale.invoice_no} بمبلغ ${formatMoney(total, currency)}`);
      setCart([]);
      setDiscount(0);
      setIsDebt(false);
      setCustomerId('');
      setTransferAccountId('');
      setCheckoutOpen(false);
      loadProducts();
      setBusy(false);
    } catch {
      saveSaleOffline();
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 h-full">
      {/* Right: barcode + product grid */}
      <div className="flex-1 flex flex-col gap-4 min-h-0">
        {(!isOnline || pendingCount > 0) && (
          <div className={`flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-semibold border ${
            !isOnline ? 'bg-amber-50 border-amber-200 text-amber-800' : 'bg-blue-50 border-blue-200 text-blue-800'
          }`}>
            <div className="flex items-center gap-2">
              <WifiOff size={18} />
              <span>
                {!isOnline
                  ? 'وضع عدم الاتصال: يتم حفظ الفواتير على الجهاز وستُرفع تلقائياً عند عودة النت.'
                  : `توجد ${pendingCount} فاتورة بانتظار المزامنة.`}
              </span>
            </div>
            {isOnline && pendingCount > 0 && (
              <button
                onClick={handleManualSync}
                disabled={syncing}
                className="flex items-center gap-1 rounded-xl bg-blue-600 text-white px-3 py-1.5 text-xs hover:bg-blue-700 transition"
              >
                <RefreshCw size={14} className={syncing ? 'animate-spin' : ''} />
                {syncing ? 'جارٍ الرفع...' : 'رفع الآن'}
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleBarcode} className="relative">
          <ScanLine size={22} className="absolute right-4 top-1/2 -translate-y-1/2 text-emerald-600" />
          <input
            ref={barcodeRef}
            dir="ltr"
            autoFocus
            placeholder="امسح الباركود هنا أو اكتبه ثم اضغط Enter..."
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            className="w-full rounded-2xl border-2 border-emerald-200 bg-white pr-13 pl-4 py-4 pr-4 text-lg font-mono focus:outline-none focus:ring-4 focus:ring-emerald-500/20 focus:border-emerald-500 transition shadow-sm"
            style={{ paddingRight: '3rem' }}
          />
        </form>
        {error && !checkoutOpen && (
          <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-100 text-rose-700 px-4 py-2.5 text-sm">
            <AlertTriangle size={16} /> {error}
          </div>
        )}
        <div className="relative">
          <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            placeholder="بحث بالاسم..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 pr-10 pl-4 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition"
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 overflow-y-auto pb-2">
          {filteredProducts.map((p) => (
            <button
              key={p.id}
              onClick={() => addToCart(p)}
              disabled={p.stock <= 0}
              className="text-right rounded-2xl border border-slate-100 bg-white p-4 shadow-sm hover:shadow-md hover:border-emerald-300 active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <p className="font-bold text-slate-800 text-sm leading-snug line-clamp-2">{p.name}</p>
              <div className="flex items-center justify-between mt-2">
                <span className="text-emerald-700 font-extrabold">{formatMoney(p.sale_price, currency)}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full ${p.stock <= p.min_stock ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500'}`}>
                  {p.stock} {p.unit}
                </span>
              </div>
            </button>
          ))}
          {!filteredProducts.length && (
            <p className="col-span-full text-center text-slate-400 py-10">لا توجد منتجات مطابقة</p>
          )}
        </div>
      </div>

      {/* Left: cart */}
      <div className="w-full lg:w-[380px] flex flex-col bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden max-h-[70vh] lg:max-h-none">
        <div className="px-5 py-4 border-b bg-slate-50/80">
          <h2 className="font-bold text-slate-800">سلة البيع ({cart.length} صنف)</h2>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-0">
          {cart.map((l) => (
            <div key={l.product.id} className="flex items-center gap-2 rounded-xl bg-slate-50 p-2.5">
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm text-slate-800 truncate">{l.product.name}</p>
                <p className="text-xs text-slate-500">{formatMoney(l.product.sale_price, currency)} × {l.quantity}</p>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => setQty(l.product.id, l.quantity - 1)} className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-600 transition"><Minus size={14} /></button>
                <span className="w-8 text-center font-bold text-sm">{l.quantity}</span>
                <button onClick={() => setQty(l.product.id, l.quantity + 1)} className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-emerald-50 hover:text-emerald-600 transition"><Plus size={14} /></button>
              </div>
              <button onClick={() => setQty(l.product.id, 0)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"><Trash2 size={16} /></button>
            </div>
          ))}
          {!cart.length && (
            <p className="text-center text-slate-400 py-12 text-sm">امسح باركود منتج أو اختره من القائمة</p>
          )}
        </div>
        <div className="border-t p-5 space-y-2 bg-slate-50/60">
          <div className="flex justify-between text-sm text-slate-600">
            <span>الإجمالي الفرعي</span><span className="font-semibold">{formatMoney(subtotal, currency)}</span>
          </div>
          {taxRate > 0 && (
            <div className="flex justify-between text-sm text-slate-600">
              <span>الضريبة ({taxRate}%)</span><span className="font-semibold">{formatMoney(tax, currency)}</span>
            </div>
          )}
          <div className="flex justify-between text-lg font-extrabold text-emerald-700 pt-1">
            <span>الإجمالي</span><span>{formatMoney(total, currency)}</span>
          </div>
          <Button
            className="w-full !py-3"
            disabled={!cart.length}
            onClick={() => setCheckoutOpen(true)}
          >
            <CreditCard size={18} className="inline ml-1" /> إتمام البيع
          </Button>
        </div>
      </div>

      {/* Checkout modal */}
      <Modal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} title="إتمام البيع">
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-slate-600 mb-2">طريقة الدفع</p>
            <div className="grid grid-cols-2 gap-2">
              {paymentMethods.map((m) => (
                <button
                  key={m.id}
                  onClick={() => { setMethodId(m.id); setIsDebt(false); if (!transferAccountId && transferAccounts.length) setTransferAccountId(transferAccounts.find((a) => a.is_default)?.id ?? transferAccounts[0].id); }}
                  className={`rounded-xl border-2 px-4 py-3 font-semibold text-sm transition-all active:scale-[0.98] ${
                    !isDebt && methodId === m.id
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-700'
                      : 'border-slate-200 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {m.name}
                </button>
              ))}
              <button
                onClick={() => setIsDebt(true)}
                className={`col-span-2 rounded-xl border-2 px-4 py-3 font-semibold text-sm transition-all active:scale-[0.98] ${
                  isDebt
                    ? 'border-amber-500 bg-amber-50 text-amber-700'
                    : 'border-slate-200 text-slate-600 hover:border-slate-300'
                }`}
              >
                بيع بالدين (على الحساب)
              </button>
            </div>
          </div>
          {isDebt && (
            <Field label="اختر الزبون (مطلوب للدين)">
              <div className="flex gap-2">
                <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} className={inputClass}>
                  <option value="">— اختر زبونًا —</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {isOnline && (
                  <Button variant="outline" onClick={() => setNewCustomerOpen(true)}><UserPlus size={16} /></Button>
                )}
              </div>
            </Field>
          )}
          {!isDebt && transferAccounts.length > 0 && (
            <Field label="حساب التحويل (إذا الدفع تحويل)">
              <select
                value={transferAccountId}
                onChange={(e) => setTransferAccountId(e.target.value)}
                className={inputClass}
              >
                <option value="">— بدون —</option>
                {transferAccounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </Field>
          )}
          <div>
            <Field label="الخصم">
              <input
                type="number"
                min={0}
                value={discount || ''}
                onChange={(e) => setDiscount(Math.max(0, Number(e.target.value)))}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-4 flex justify-between items-center">
            <span className="font-semibold text-emerald-800">المبلغ المستحق</span>
            <span className="text-xl font-extrabold text-emerald-700">{formatMoney(total, currency)}</span>
          </div>
          {error && checkoutOpen && (
            <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>
          )}
          <div className="flex gap-2">
            <Button className="flex-1 !py-3" disabled={busy || (isDebt && !customerId)} onClick={completeSale}>
              {busy ? 'جارٍ الحفظ...' : !isOnline ? 'حفظ محلياً (أوفلاين)' : 'تأكيد البيع'}
            </Button>
            <Button variant="ghost" onClick={() => setCheckoutOpen(false)}>إلغاء</Button>
          </div>
        </div>
      </Modal>

      {/* New customer quick modal */}
      <Modal open={newCustomerOpen} onClose={() => setNewCustomerOpen(false)} title="إضافة زبون جديد">
        <div className="space-y-4">
          <Field label="اسم الزبون">
            <input value={newCustomerName} onChange={(e) => setNewCustomerName(e.target.value)} className={inputClass} />
          </Field>
          <Field label="رقم الهاتف (اختياري)">
            <input value={newCustomerPhone} onChange={(e) => setNewCustomerPhone(e.target.value)} className={inputClass} />
          </Field>
          <Button className="w-full" onClick={addNewCustomer}>حفظ الزبون</Button>
        </div>
      </Modal>

      {/* Success toast */}
      {success && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl bg-emerald-600 text-white px-5 py-4 shadow-2xl shadow-emerald-600/30 animate-[fadeIn_0.2s]">
          <CheckCircle2 size={22} />
          <span className="font-semibold text-sm">{success}</span>
          <button onClick={() => setSuccess(null)} className="text-emerald-100 hover:text-white">✕</button>
        </div>
      )}
    </div>
  );
}
