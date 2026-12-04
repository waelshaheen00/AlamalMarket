import { supabase, type Product, type Customer } from './supabase';

export type OfflineSalePayload = {
  id: string;
  created_at: string;
  sale: {
    user_id: string | null;
    customer_id: string | null;
    payment_method_id: string | null;
    transfer_account_id: string | null;
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    paid: number;
    is_debt: boolean;
  };
  items: {
    product_id: string;
    product_name: string;
    price: number;
    quantity: number;
    total: number;
  }[];
};

const KEYS = {
  PRODUCTS: 'alamal_cache_products',
  CUSTOMERS: 'alamal_cache_customers',
  PENDING_SALES: 'alamal_pending_sales',
};

export const offlineCache = {
  saveProducts: (data: Product[]) => localStorage.setItem(KEYS.PRODUCTS, JSON.stringify(data)),
  getProducts: (): Product[] => {
    try { return JSON.parse(localStorage.getItem(KEYS.PRODUCTS) || '[]'); } catch { return []; }
  },
  saveCustomers: (data: Customer[]) => localStorage.setItem(KEYS.CUSTOMERS, JSON.stringify(data)),
  getCustomers: (): Customer[] => {
    try { return JSON.parse(localStorage.getItem(KEYS.CUSTOMERS) || '[]'); } catch { return []; }
  },
};

export function getPendingSales(): OfflineSalePayload[] {
  try {
    return JSON.parse(localStorage.getItem(KEYS.PENDING_SALES) || '[]');
  } catch {
    return [];
  }
}

export function queueOfflineSale(payload: OfflineSalePayload) {
  const current = getPendingSales();
  current.push(payload);
  localStorage.setItem(KEYS.PENDING_SALES, JSON.stringify(current));

  // خصم الكميات محلياً من الكاش حتى لا تُباع كمية غير متوفرة
  const products = offlineCache.getProducts();
  const updated = products.map((p) => {
    const soldItem = payload.items.find((i) => i.product_id === p.id);
    return soldItem ? { ...p, stock: Math.max(0, p.stock - soldItem.quantity) } : p;
  });
  offlineCache.saveProducts(updated);
}

export async function syncPendingSales(): Promise<number> {
  if (!navigator.onLine) return 0;
  const queue = getPendingSales();
  if (!queue.length) return 0;

  const remaining: OfflineSalePayload[] = [];
  let syncedCount = 0;

  for (const entry of queue) {
    try {
      const { data: sale, error: saleErr } = await supabase
        .from('sales')
        .insert({ ...entry.sale, created_at: entry.created_at })
        .select()
        .single();

      if (saleErr || !sale) {
        remaining.push(entry);
        continue;
      }

      const itemsWithSaleId = entry.items.map((item) => ({
        ...item,
        sale_id: sale.id,
      }));

      const { error: itemsErr } = await supabase.from('sale_items').insert(itemsWithSaleId);
      if (itemsErr) {
        remaining.push(entry);
        continue;
      }

      for (const item of entry.items) {
        const { data: prod } = await supabase
          .from('products')
          .select('stock')
          .eq('id', item.product_id)
          .maybeSingle();

        if (prod) {
          await supabase
            .from('products')
            .update({ stock: prod.stock - item.quantity })
            .eq('id', item.product_id);
        }

        await supabase.from('stock_movements').insert({
          product_id: item.product_id,
          change: -item.quantity,
          reason: `بيع (مزامنة أوفلاين) - فاتورة #${sale.invoice_no}`,
        });
      }

      syncedCount++;
    } catch {
      remaining.push(entry);
    }
  }

  localStorage.setItem(KEYS.PENDING_SALES, JSON.stringify(remaining));
  return syncedCount;
}
