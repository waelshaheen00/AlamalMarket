import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, PackageSearch, Search } from 'lucide-react';
import { supabase, formatMoney, type Product, type Category } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button, EmptyState } from '@/components/ui';

const emptyForm = {
  name: '',
  barcode: '',
  category_id: '',
  buy_price: 0,
  sale_price: 0,
  stock: 0,
  min_stock: 5,
  unit: 'قطعة',
  production_date: '',
  expiry_date: '',
};

export default function Products() {
  const { settings, isAdmin } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [newCat, setNewCat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const currency = settings?.currency ?? '₪';

  const isExpiring = (p: Product) => {
    if (!p.expiry_date) return false;
    const d = new Date(p.expiry_date);
    const today = new Date(new Date().toDateString());
    const in30 = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    return d >= today && d <= in30;
  };
  const isExpired = (p: Product) => {
    if (!p.expiry_date) return false;
    return new Date(p.expiry_date) < new Date(new Date().toDateString());
  };

  const load = useCallback(async () => {
    const [prodRes, catRes] = await Promise.all([
      supabase.from('products').select('*').order('name'),
      supabase.from('categories').select('*').order('name'),
    ]);
    setProducts(prodRes.data ?? []);
    setCategories(catRes.data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filterCat && p.category_id !== filterCat) return false;
      if (!q) return true;
      return p.name.toLowerCase().includes(q) || (p.barcode ?? '').includes(q);
    });
  }, [products, search, filterCat]);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm);
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setForm({
      name: p.name,
      barcode: p.barcode ?? '',
      category_id: p.category_id ?? '',
      buy_price: p.buy_price,
      sale_price: p.sale_price,
      stock: p.stock,
      min_stock: p.min_stock,
      unit: p.unit,
      production_date: p.production_date ?? '',
      expiry_date: p.expiry_date ?? '',
    });
    setError(null);
    setModalOpen(true);
  };

  const save = async () => {
    if (!form.name.trim()) {
      setError('اسم الصنف مطلوب');
      return;
    }
    setBusy(true);
    const payload = {
      name: form.name.trim(),
      barcode: form.barcode.trim() || null,
      category_id: form.category_id || null,
      buy_price: Number(form.buy_price) || 0,
      sale_price: Number(form.sale_price) || 0,
      stock: Number(form.stock) || 0,
      min_stock: Number(form.min_stock) || 0,
      unit: form.unit.trim() || 'قطعة',
      production_date: form.production_date || null,
      expiry_date: form.expiry_date || null,
    };
    let err;
    if (editing) {
      ({ error: err } = await supabase.from('products').update(payload).eq('id', editing.id));
    } else {
      ({ error: err } = await supabase.from('products').insert(payload));
    }
    if (err) {
      setError(err.code === '23505' ? 'الباركود مستخدم لصنف آخر' : 'حدث خطأ أثناء الحفظ');
      setBusy(false);
      return;
    }
    setModalOpen(false);
    setBusy(false);
    load();
  };

  const remove = async (p: Product) => {
    if (!confirm(`هل أنت متأكد من حذف "${p.name}"؟`)) return;
    await supabase.from('products').delete().eq('id', p.id);
    load();
  };

  const addCategory = async () => {
    if (!newCat.trim()) return;
    const { error: err } = await supabase.from('categories').insert({ name: newCat.trim() });
    if (err) {
      alert('هذا القسم موجود بالفعل');
      return;
    }
    setNewCat('');
    load();
  };

  const removeCategory = async (c: Category) => {
    if (!confirm(`حذف القسم "${c.name}"؟ المنتجات المرتبطة ستبقى بدون قسم.`)) return;
    await supabase.from('categories').delete().eq('id', c.id);
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            placeholder="بحث بالاسم أو الباركود..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-xl border border-slate-200 pr-10 pl-4 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
          />
        </div>
        <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className={`rounded-xl border border-slate-200 px-3 py-2.5 bg-white ${inputClass} sm:w-52`}>
          <option value="">كل الأقسام</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        {isAdmin && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setCatOpen(true)}>الأقسام</Button>
            <Button onClick={openAdd}><Plus size={16} className="inline ml-1" /> صنف جديد</Button>
          </div>
        )}
      </div>

      {filtered.length ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-right px-4 py-3 font-semibold">الصنف</th>
                  <th className="text-right px-4 py-3 font-semibold">الباركود</th>
                  <th className="text-right px-4 py-3 font-semibold">القسم</th>
                  <th className="text-left px-4 py-3 font-semibold">سعر الشراء</th>
                  <th className="text-left px-4 py-3 font-semibold">سعر البيع</th>
                  <th className="text-left px-4 py-3 font-semibold">المخزون</th>
                  <th className="text-right px-4 py-3 font-semibold">الصلاحية</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {filtered.map((p) => {
                  const cat = categories.find((c) => c.id === p.category_id);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-3 font-bold text-slate-800">{p.name}</td>
                      <td className="px-4 py-3 text-slate-500 font-mono text-xs" dir="ltr">{p.barcode ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{cat?.name ?? '—'}</td>
                      <td className="px-4 py-3 text-left text-slate-600">{formatMoney(p.buy_price, currency)}</td>
                      <td className="px-4 py-3 text-left font-bold text-emerald-700">{formatMoney(p.sale_price, currency)}</td>
                      <td className="px-4 py-3 text-left">
                        <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${isExpired(p) ? 'bg-rose-100 text-rose-700' : isExpiring(p) ? 'bg-amber-50 text-amber-700' : p.stock <= p.min_stock ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'}`}>
                          {isExpired(p) ? 'منتهي الصلاحية' : isExpiring(p) ? 'قارب على الانتهاء' : `${p.stock} ${p.unit}`}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {p.production_date && <div>إنتاج: {new Date(p.production_date).toLocaleDateString('ar-EG')}</div>}
                        {p.expiry_date && <div className={isExpired(p) ? 'text-rose-600 font-bold' : isExpiring(p) ? 'text-amber-600 font-bold' : ''}>انتهاء: {new Date(p.expiry_date).toLocaleDateString('ar-EG')}</div>}
                        {!p.production_date && !p.expiry_date && '—'}
                      </td>
                      {isAdmin ? (
                        <td className="px-4 py-3">
                          <div className="flex gap-1 justify-end">
                            <button onClick={() => openEdit(p)} className="p-2 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"><Pencil size={16} /></button>
                            <button onClick={() => remove(p)} className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition"><Trash2 size={16} /></button>
                          </div>
                        </td>
                      ) : (
                        <td className="px-4 py-3"></td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <EmptyState icon={<PackageSearch size={28} />} title="لا توجد أصناف" hint="أضف صنفًا جديدًا للبدء" />
      )}

      {/* Product modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'تعديل صنف' : 'صنف جديد'} wide>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="اسم الصنف *">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="الباركود">
            <input dir="ltr" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} className={`${inputClass} font-mono`} />
          </Field>
          <Field label="القسم">
            <select value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })} className={inputClass}>
              <option value="">— بدون —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </Field>
          <Field label="الوحدة">
            <input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className={inputClass} />
          </Field>
          <Field label="سعر الشراء">
            <input type="number" min={0} value={form.buy_price} onChange={(e) => setForm({ ...form, buy_price: Number(e.target.value) })} className={inputClass} />
          </Field>
          <Field label="سعر البيع">
            <input type="number" min={0} value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: Number(e.target.value) })} className={inputClass} />
          </Field>
          <Field label="الكمية بالمخزون">
            <input type="number" min={0} value={form.stock} onChange={(e) => setForm({ ...form, stock: Number(e.target.value) })} className={inputClass} />
          </Field>
          <Field label="حد التنبيه (أقل كمية)">
            <input type="number" min={0} value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: Number(e.target.value) })} className={inputClass} />
          </Field>
          <Field label="تاريخ الإنتاج (اختياري)">
            <input type="date" value={form.production_date} onChange={(e) => setForm({ ...form, production_date: e.target.value })} className={inputClass} />
          </Field>
          <Field label="تاريخ الانتهاء (اختياري)">
            <input type="date" value={form.expiry_date} onChange={(e) => setForm({ ...form, expiry_date: e.target.value })} className={inputClass} />
          </Field>
        </div>
        {error && <div className="mt-4 rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}
        <div className="flex gap-2 mt-5">
          <Button className="flex-1" onClick={save} disabled={busy}>{busy ? 'جارٍ الحفظ...' : 'حفظ'}</Button>
          <Button variant="ghost" onClick={() => setModalOpen(false)}>إلغاء</Button>
        </div>
      </Modal>

      {/* Categories modal */}
      <Modal open={catOpen} onClose={() => setCatOpen(false)} title="إدارة الأقسام">
        <div className="flex gap-2 mb-4">
          <input placeholder="اسم القسم الجديد" value={newCat} onChange={(e) => setNewCat(e.target.value)} className={inputClass} />
          <Button onClick={addCategory}><Plus size={16} /></Button>
        </div>
        <div className="space-y-2">
          {categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
              <span className="font-semibold text-slate-700">{c.name}</span>
              <button onClick={() => removeCategory(c)} className="p-1.5 text-slate-400 hover:text-rose-600 transition"><Trash2 size={16} /></button>
            </div>
          ))}
          {!categories.length && <p className="text-center text-slate-400 py-6">لا توجد أقسام بعد</p>}
        </div>
      </Modal>
    </div>
  );
}
