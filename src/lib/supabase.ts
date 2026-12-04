import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL || 'https://gndfxlrkszasnsilpuon.supabase.co';
const supabaseAnonKey =
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_e6db5AgA18QxS9wMysf95Q_bIcYs...'; // ضع مفتاح Publishable key الكامل هنا

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: { persistSession: false },
});

export type Settings = {
  id: number;
  store_name: string;
  logo_url: string | null;
  phone: string | null;
  address: string | null;
  currency: string;
  tax_rate: number;
  receipt_footer: string | null;
};

export type AppUser = {
  id: string;
  username: string;
  password: string;
  full_name: string;
  role: 'admin' | 'cashier';
  is_active: boolean;
  created_at: string;
};

export type PaymentMethod = {
  id: string;
  name: string;
  is_default: boolean;
};

export type Category = {
  id: string;
  name: string;
};

export type Product = {
  id: string;
  barcode: string | null;
  name: string;
  category_id: string | null;
  buy_price: number;
  sale_price: number;
  stock: number;
  min_stock: number;
  unit: string;
  production_date: string | null;
  expiry_date: string | null;
};

export type TransferAccount = {
  id: string;
  name: string;
  kind: 'bank' | 'wallet' | 'other';
  details: string | null;
  is_default: boolean;
};

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  debt_limit: number;
};

export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  notes: string | null;
};

export type Sale = {
  id: string;
  invoice_no: number;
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
  notes: string | null;
  created_at: string;
};

export type SaleItem = {
  id: string;
  sale_id: string;
  product_id: string | null;
  product_name: string;
  price: number;
  quantity: number;
  total: number;
};

export type Payment = {
  id: string;
  direction: 'in' | 'out';
  customer_id: string | null;
  supplier_id: string | null;
  amount: number;
  method: string | null;
  notes: string | null;
  transfer_account_id: string | null;
  payment_request_id?: string | null;
  created_at: string;
};

export type SupplierPurchase = {
  id: string;
  supplier_id: string | null;
  product_id: string | null;
  quantity: number;
  unit_cost: number;
  total: number;
  is_debt: boolean;
  notes: string | null;
  payment_method_id: string | null;
  transfer_account_id: string | null;
  created_at: string;
};

export type ExpenseCategory = {
  id: string;
  name: string;
};

export type Expense = {
  id: string;
  category_id: string | null;
  amount: number;
  notes: string | null;
  payment_method_id: string | null;
  transfer_account_id: string | null;
  created_at: string;
};

export type PaymentRequest = {
  id: string;
  customer_id: string;
  amount: number;
  note: string | null;
  status: 'pending' | 'approved' | 'rejected';
  transfer_account_id: string | null;
  reviewed_at: string | null;
  created_at: string;
};

export const formatMoney = (n: number, currency = '₪') =>
  `${(Number(n) || 0).toLocaleString('ar-EG', { maximumFractionDigits: 2 })} ${currency}`;

/** تقريب لخانتين عشريتين لتفادي أخطاء الفاصلة العائمة (مثال: 45 تصبح 44.99999). */
export const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

/** تحويل الأرقام العربية/الهندية إلى لاتينية وإبقاء الأرقام فقط (لمطابقة الهاتف). */
export const normalizePhone = (v: string) =>
  v
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '');

/** توحيد الاسم للمقارنة: إزالة التشكيل والمسافات الزائدة وتوحيد الهمزات والياء/الألف المقصورة. */
export const normalizeName = (v: string) =>
  v
    .replace(/[\u064b-\u065f\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * الحساب الوحيد المعتمد لدين الزبون:
 *   الدين = مجموع (إجمالي − المدفوع) لفواتير الدين  −  مجموع الدفعات المستلمة (direction = in)
 * طلبات السداد المقبولة تُسجَّل كدفعة في جدول payments عند الموافقة،
 * لذلك لا تُخصم مرة ثانية من الطلبات (كان هذا سبب الخصم المزدوج).
 */
export function customerBalance(
  customerId: string,
  sales: Pick<Sale, 'customer_id' | 'is_debt' | 'total' | 'paid'>[],
  payments: Pick<Payment, 'customer_id' | 'direction' | 'amount'>[],
) {
  const owed = sales
    .filter((s) => s.customer_id === customerId && s.is_debt)
    .reduce((sum, s) => sum + (Number(s.total) || 0) - (Number(s.paid) || 0), 0);
  const paid = payments
    .filter((p) => p.customer_id === customerId && p.direction === 'in')
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  return { owed: round2(owed), paid: round2(paid), debt: round2(owed - paid) };
}
