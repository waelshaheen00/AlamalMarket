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
