import { useEffect, useRef, useState } from 'react';
import { Store, Users, CreditCard, Save, Trash2, ShieldCheck, Upload, Wallet, Building2, Star, Pencil, KeyRound, AlertTriangle } from 'lucide-react';
import { supabase, type AppUser, type PaymentMethod, type TransferAccount } from '@/lib/supabase';
import { useApp } from '@/context/AppContext';
import { Modal, Field, inputClass, Button } from '@/components/ui';

type UserForm = { username: string; password: string; full_name: string; role: 'admin' | 'cashier' };
type AccountForm = { name: string; kind: 'bank' | 'wallet' | 'other'; details: string };

export default function Settings() {
  const { settings, refreshSettings, refreshPaymentMethods, refreshTransferAccounts, user, isAdmin } = useApp();
  const [form, setForm] = useState({
    store_name: '',
    logo_url: '',
    phone: '',
    address: '',
    currency: '₪',
    tax_rate: 0,
    receipt_footer: '',
  });
  const [uploading, setUploading] = useState(false);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [accounts, setAccounts] = useState<TransferAccount[]>([]);
  const [newMethod, setNewMethod] = useState('');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwTarget, setPwTarget] = useState<AppUser | null>(null);
  const [newPw, setNewPw] = useState('');
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [userForm, setUserForm] = useState<UserForm>({ username: '', password: '', full_name: '', role: 'cashier' });
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<TransferAccount | null>(null);
  const [accountForm, setAccountForm] = useState<AccountForm>({ name: '', kind: 'bank', details: '' });
  const [saved, setSaved] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPw, setResetPw] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (settings) {
      setForm({
        store_name: settings.store_name,
        logo_url: settings.logo_url ?? '',
        phone: settings.phone ?? '',
        address: settings.address ?? '',
        currency: settings.currency,
        tax_rate: Number(settings.tax_rate),
        receipt_footer: settings.receipt_footer ?? '',
      });
    }
  }, [settings]);

  const loadUsers = async () => {
    const { data } = await supabase.from('app_users').select('*').order('created_at');
    setUsers(data ?? []);
  };

  const loadMethods = async () => {
    const { data } = await supabase.from('payment_methods').select('*').order('is_default', { ascending: false });
    setMethods(data ?? []);
  };

  const loadAccounts = async () => {
    const { data } = await supabase.from('transfer_accounts').select('*').order('is_default', { ascending: false });
    setAccounts(data ?? []);
  };

  useEffect(() => {
    loadUsers();
    loadMethods();
    loadAccounts();
  }, []);

  const uploadLogo = async (file: File) => {
    setUploading(true);
    setError(null);
    const ext = file.name.split('.').pop() ?? 'png';
    const path = `logo-${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage.from('logos').upload(path, file, { upsert: true });
    if (upErr) {
      setError('فشل رفع الصورة: ' + upErr.message);
      setUploading(false);
      return;
    }
    const { data: urlData } = supabase.storage.from('logos').getPublicUrl(path);
    setForm((f) => ({ ...f, logo_url: urlData.publicUrl }));
    setUploading(false);
  };

  const saveSettings = async () => {
    setBusy(true);
    await supabase
      .from('settings')
      .update({
        store_name: form.store_name.trim() || 'سوبر ماركت',
        logo_url: form.logo_url.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        currency: form.currency.trim() || '₪',
        tax_rate: Number(form.tax_rate) || 0,
        receipt_footer: form.receipt_footer.trim() || null,
      })
      .eq('id', 1);
    await refreshSettings();
    setBusy(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  const saveUser = async () => {
    if (!userForm.username.trim() || !userForm.password.trim()) {
      setError('اسم المستخدم وكلمة المرور مطلوبان');
      return;
    }
    setBusy(true);
    setError(null);
    let err;
    if (editingUser) {
      ({ error: err } = await supabase
        .from('app_users')
        .update({
          username: userForm.username.trim(),
          password: userForm.password,
          full_name: userForm.full_name.trim(),
          role: userForm.role,
        })
        .eq('id', editingUser.id));
    } else {
      ({ error: err } = await supabase.from('app_users').insert({
        username: userForm.username.trim(),
        password: userForm.password,
        full_name: userForm.full_name.trim(),
        role: userForm.role,
      }));
    }
    if (err) {
      setError(err.code === '23505' ? 'اسم المستخدم موجود بالفعل' : 'حدث خطأ أثناء الحفظ');
      setBusy(false);
      return;
    }
    setUserModalOpen(false);
    setBusy(false);
    loadUsers();
  };

  const changePassword = async () => {
    if (!pwTarget || newPw.trim().length < 3) {
      setError('كلمة المرور قصيرة جدًا');
      return;
    }
    setBusy(true);
    await supabase.from('app_users').update({ password: newPw }).eq('id', pwTarget.id);
    setPwModalOpen(false);
    setNewPw('');
    setBusy(false);
  };

  const deleteUser = async (u: AppUser) => {
    if (u.id === user?.id) {
      alert('لا يمكنك حذف الحساب الذي تستخدمه الآن');
      return;
    }
    if (!confirm(`حذف المستخدم "${u.username}"؟`)) return;
    await supabase.from('app_users').delete().eq('id', u.id);
    loadUsers();
  };

  const toggleUserActive = async (u: AppUser) => {
    if (u.id === user?.id) {
      alert('لا يمكنك تعطيل الحساب الذي تستخدمه الآن');
      return;
    }
    await supabase.from('app_users').update({ is_active: !u.is_active }).eq('id', u.id);
    loadUsers();
  };

  const addMethod = async () => {
    if (!newMethod.trim()) return;
    await supabase.from('payment_methods').insert({ name: newMethod.trim() });
    setNewMethod('');
    loadMethods();
    refreshPaymentMethods();
  };

  const deleteMethod = async (m: PaymentMethod) => {
    if (!confirm(`حذف طريقة الدفع "${m.name}"؟`)) return;
    await supabase.from('payment_methods').delete().eq('id', m.id);
    loadMethods();
    refreshPaymentMethods();
  };

  const setDefaultMethod = async (m: PaymentMethod) => {
    await supabase.from('payment_methods').update({ is_default: false });
    await supabase.from('payment_methods').update({ is_default: true }).eq('id', m.id);
    loadMethods();
    refreshPaymentMethods();
  };

  const saveAccount = async () => {
    if (!accountForm.name.trim()) {
      setError('اسم الحساب مطلوب');
      return;
    }
    setBusy(true);
    setError(null);
    let err;
    if (editingAccount) {
      ({ error: err } = await supabase
        .from('transfer_accounts')
        .update({ name: accountForm.name.trim(), kind: accountForm.kind, details: accountForm.details.trim() || null })
        .eq('id', editingAccount.id));
    } else {
      ({ error: err } = await supabase.from('transfer_accounts').insert({
        name: accountForm.name.trim(),
        kind: accountForm.kind,
        details: accountForm.details.trim() || null,
      }));
    }
    if (err) {
      setError('حدث خطأ أثناء الحفظ');
      setBusy(false);
      return;
    }
    setAccountModalOpen(false);
    setBusy(false);
    loadAccounts();
    refreshTransferAccounts();
  };

  const deleteAccount = async (a: TransferAccount) => {
    if (!confirm(`حذف حساب التحويل "${a.name}"؟ الفواتير المرتبطة به ستبقى لكن بدون حساب.`)) return;
    await supabase.from('transfer_accounts').delete().eq('id', a.id);
    loadAccounts();
    refreshTransferAccounts();
  };

  const setDefaultAccount = async (a: TransferAccount) => {
    await supabase.from('transfer_accounts').update({ is_default: false });
    await supabase.from('transfer_accounts').update({ is_default: true }).eq('id', a.id);
    loadAccounts();
    refreshTransferAccounts();
  };

  const resetProgram = async () => {
    if (!user || !resetPw) return;
    setBusy(true);
    setResetError(null);
    const { error: rpcErr } = await supabase.rpc('reset_app_data', {
      p_user_id: user.id,
      p_password: resetPw,
    });
    setBusy(false);
    if (rpcErr) {
      setResetError(
        rpcErr.message.includes('invalid_admin_password')
          ? 'كلمة مرور المدير غير صحيحة'
          : 'تعذر تصفير البرنامج: ' + rpcErr.message,
      );
      return;
    }
    // تنظيف البيانات المحلية (الكاش، المبيعات المعلقة، الحسابات المخفية)
    try {
      ['alamal_cache_products', 'alamal_cache_customers', 'alamal_pending_sales', 'alamal_hidden_debt_customers_v1'].forEach(
        (k) => localStorage.removeItem(k),
      );
    } catch {
      // ignore
    }
    setResetOpen(false);
    setResetPw('');
    alert('تم تصفير البرنامج نهائيًا.');
    window.location.reload();
  };

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Store settings */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Store size={20} />
          </div>
          <h3 className="font-bold text-lg text-slate-800">بيانات المتجر</h3>
        </div>

        {/* Logo upload */}
        <div className="flex items-center gap-4 mb-5 p-4 rounded-2xl bg-slate-50">
          {form.logo_url ? (
            <img src={form.logo_url} alt="logo" className="w-20 h-20 rounded-2xl object-cover shadow-md" />
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-emerald-600 flex items-center justify-center text-white shadow-md">
              <Store size={32} />
            </div>
          )}
          <div className="flex-1">
            <p className="text-sm font-semibold text-slate-700 mb-2">شعار المتجر (يظهر في شاشة الدخول والقائمة الجانبية)</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={uploading}>
                <Upload size={15} className="inline ml-1" /> {uploading ? 'جارٍ الرفع...' : 'رفع صورة'}
              </Button>
              {form.logo_url && (
                <Button variant="ghost" onClick={() => setForm({ ...form, logo_url: '' })}>إزالة</Button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadLogo(f);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="اسم السوبر ماركت">
            <input value={form.store_name} onChange={(e) => setForm({ ...form, store_name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="الهاتف">
            <input dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputClass} />
          </Field>
          <Field label="العنوان">
            <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} />
          </Field>
          <Field label="رمز العملة">
            <input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inputClass} />
          </Field>
          <Field label="نسبة الضريبة %">
            <input type="number" min={0} value={form.tax_rate} onChange={(e) => setForm({ ...form, tax_rate: Number(e.target.value) })} className={inputClass} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="تذييل الفاتورة">
              <input value={form.receipt_footer} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} className={inputClass} placeholder="شكرًا لزيارتكم..." />
            </Field>
          </div>
        </div>
        <div className="flex items-center gap-3 mt-5">
          <Button onClick={saveSettings} disabled={busy}>
            <Save size={16} className="inline ml-1" /> {busy ? 'جارٍ الحفظ...' : 'حفظ الإعدادات'}
          </Button>
          {saved && <span className="text-sm font-semibold text-emerald-600">تم الحفظ بنجاح</span>}
        </div>
      </div>

      {/* Users management */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Users size={20} />
            </div>
            <div>
              <h3 className="font-bold text-lg text-slate-800">المستخدمون</h3>
              <p className="text-xs text-slate-400">تحكم كامل في أسماء المستخدمين وكلمات المرور والصلاحيات</p>
            </div>
          </div>
          <Button
            onClick={() => {
              setEditingUser(null);
              setUserForm({ username: '', password: '', full_name: '', role: 'cashier' });
              setError(null);
              setUserModalOpen(true);
            }}
          >
            مستخدم جديد
          </Button>
        </div>
        <div className="space-y-2">
          {users.map((u) => (
            <div key={u.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 px-4 py-3">
              <div className="flex-1 min-w-40">
                <p className="font-bold text-slate-800 text-sm">
                  {u.full_name || u.username}
                  {u.id === user?.id && <span className="text-emerald-600 text-xs mr-2">(أنت)</span>}
                </p>
                <p className="text-xs text-slate-400" dir="ltr">@{u.username}</p>
              </div>
              <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${u.role === 'admin' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                {u.role === 'admin' ? 'مدير' : 'كاشير'}
              </span>
              <button
                onClick={() => toggleUserActive(u)}
                className={`px-2.5 py-1 rounded-full text-xs font-bold transition ${u.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-600'}`}
              >
                {u.is_active ? 'نشط' : 'معطّل'}
              </button>
              <div className="flex gap-1">
                <button
                  onClick={() => { setPwTarget(u); setNewPw(''); setError(null); setPwModalOpen(true); }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-amber-700 hover:bg-amber-50 transition flex items-center gap-1"
                  title="تغيير كلمة المرور"
                >
                  <KeyRound size={13} /> كلمة المرور
                </button>
                <button
                  onClick={() => {
                    setEditingUser(u);
                    setUserForm({ username: u.username, password: u.password, full_name: u.full_name, role: u.role });
                    setError(null);
                    setUserModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 hover:bg-emerald-50 transition flex items-center gap-1"
                >
                  <Pencil size={13} /> تعديل
                </button>
                {u.id !== user?.id && (
                  <button onClick={() => deleteUser(u)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Transfer accounts */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Wallet size={20} />
            </div>
            <div>
              <h3 className="font-bold text-lg text-slate-800">حسابات التحويل</h3>
              <p className="text-xs text-slate-400">حسابات البنوك والمحافظ التي تستقبل التحويلات</p>
            </div>
          </div>
          <Button
            onClick={() => {
              setEditingAccount(null);
              setAccountForm({ name: '', kind: 'bank', details: '' });
              setError(null);
              setAccountModalOpen(true);
            }}
          >
            حساب جديد
          </Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {accounts.map((a) => (
            <div key={a.id} className={`group flex items-center gap-3 rounded-xl border px-4 py-3 ${a.is_default ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
              {a.kind === 'bank' ? <Building2 size={18} className="text-slate-400" /> : <Wallet size={18} className="text-slate-400" />}
              <div className="flex-1 min-w-0">
                <p className="font-bold text-slate-800 text-sm flex items-center gap-1.5">
                  {a.name}
                  {a.is_default && <Star size={13} className="text-amber-500 fill-amber-400" />}
                </p>
                {a.details && <p className="text-xs text-slate-400 truncate" dir="ltr">{a.details}</p>}
              </div>
              <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                {!a.is_default && (
                  <button onClick={() => setDefaultAccount(a)} className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 transition" title="تعيين كافتراضي">
                    <Star size={15} />
                  </button>
                )}
                <button
                  onClick={() => {
                    setEditingAccount(a);
                    setAccountForm({ name: a.name, kind: a.kind, details: a.details ?? '' });
                    setError(null);
                    setAccountModalOpen(true);
                  }}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 transition"
                >
                  <Pencil size={15} />
                </button>
                <button onClick={() => deleteAccount(a)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
          {!accounts.length && <p className="text-sm text-slate-400 py-4 sm:col-span-2 text-center">لا توجد حسابات تحويل بعد — أضف حساب البنك أو المحفظة</p>}
        </div>
      </div>

      {/* Payment methods */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CreditCard size={20} />
          </div>
          <h3 className="font-bold text-lg text-slate-800">طرق الدفع</h3>
        </div>
        <div className="flex gap-2 mb-4">
          <input placeholder="اسم طريقة دفع جديدة" value={newMethod} onChange={(e) => setNewMethod(e.target.value)} className={inputClass} />
          <Button onClick={addMethod}>إضافة</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {methods.map((m) => (
            <div key={m.id} className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold ${m.is_default ? 'border-emerald-300 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-700'}`}>
              <button onClick={() => setDefaultMethod(m)} className="transition hover:opacity-70" title="تعيين كافتراضي">
                {m.name} {m.is_default && '★'}
              </button>
              <button onClick={() => deleteMethod(m)} className="text-slate-300 hover:text-rose-500 transition">
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-400 mt-3">اضغط على أي طريقة دفع لجعلها الافتراضية (★)</p>
      </div>

      {/* Danger zone: factory reset */}
      {isAdmin && (
        <div className="bg-white rounded-2xl border border-rose-200 shadow-sm p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <AlertTriangle size={20} />
            </div>
            <div>
              <h3 className="font-bold text-lg text-rose-700">منطقة الخطر</h3>
              <p className="text-xs text-slate-400">تصفير البرنامج بالكامل</p>
            </div>
          </div>
          <p className="text-sm text-slate-600 mb-4">
            يحذف نهائيًا: المبيعات والفواتير، الأصناف والتصنيفات، الزبائن والموردين، الديون والدفعات،
            التوريدات، المصروفات وحركات المخزون. تبقى فقط المستخدمون وإعدادات المتجر وطرق الدفع وحسابات
            التحويل. لا يمكن التراجع عن هذه العملية.
          </p>
          <Button
            variant="danger"
            onClick={() => {
              setResetPw('');
              setResetError(null);
              setResetOpen(true);
            }}
          >
            <Trash2 size={16} className="inline ml-1" /> تصفير البرنامج نهائيًا
          </Button>
        </div>
      )}

      {/* Reset confirmation modal */}
      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="تأكيد تصفير البرنامج">
        <div className="space-y-4">
          <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">
            سيتم حذف كل بيانات البرنامج نهائيًا ولا يمكن استرجاعها. أدخل كلمة مرور المدير للمتابعة.
          </div>
          <Field label="كلمة مرور المدير">
            <input
              type="password"
              dir="ltr"
              autoFocus
              value={resetPw}
              onChange={(e) => setResetPw(e.target.value)}
              className={`${inputClass} font-mono`}
            />
          </Field>
          {resetError && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{resetError}</div>}
          <Button variant="danger" className="w-full" onClick={resetProgram} disabled={busy || !resetPw}>
            {busy ? 'جارٍ التصفير...' : 'تأكيد التصفير النهائي'}
          </Button>
        </div>
      </Modal>

      {/* User add/edit modal */}
      <Modal open={userModalOpen} onClose={() => setUserModalOpen(false)} title={editingUser ? 'تعديل مستخدم' : 'مستخدم جديد'}>
        <div className="space-y-4">
          <Field label="الاسم الكامل">
            <input value={userForm.full_name} onChange={(e) => setUserForm({ ...userForm, full_name: e.target.value })} className={inputClass} />
          </Field>
          <Field label="اسم المستخدم *">
            <input dir="ltr" value={userForm.username} onChange={(e) => setUserForm({ ...userForm, username: e.target.value })} className={`${inputClass} font-mono`} />
          </Field>
          <Field label="كلمة المرور *">
            <input dir="ltr" value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} className={`${inputClass} font-mono`} />
          </Field>
          <Field label="الصلاحية">
            <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value as 'admin' | 'cashier' })} className={inputClass}>
              <option value="cashier">كاشير (بيع فقط)</option>
              <option value="admin">مدير (كل الصلاحيات)</option>
            </select>
          </Field>
          {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}
          <Button className="w-full" onClick={saveUser} disabled={busy}>حفظ</Button>
          {editingUser && (
            <p className="text-xs text-slate-400 flex items-center gap-1.5">
              <ShieldCheck size={13} /> تأكد من استخدام كلمة مرور قوية
            </p>
          )}
        </div>
      </Modal>

      {/* Password change modal */}
      <Modal open={pwModalOpen} onClose={() => setPwModalOpen(false)} title={`تغيير كلمة مرور: ${pwTarget?.full_name || pwTarget?.username || ''}`}>
        <div className="space-y-4">
          <Field label="كلمة المرور الجديدة">
            <input dir="ltr" value={newPw} onChange={(e) => setNewPw(e.target.value)} className={`${inputClass} font-mono`} autoFocus />
          </Field>
          {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}
          <Button className="w-full" onClick={changePassword} disabled={busy || !newPw.trim()}>تغيير كلمة المرور</Button>
        </div>
      </Modal>

      {/* Transfer account modal */}
      <Modal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} title={editingAccount ? 'تعديل حساب تحويل' : 'حساب تحويل جديد'}>
        <div className="space-y-4">
          <Field label="اسم الحساب *">
            <input value={accountForm.name} onChange={(e) => setAccountForm({ ...accountForm, name: e.target.value })} className={inputClass} placeholder="مثال: حساب بنك فلسطين" />
          </Field>
          <Field label="النوع">
            <select value={accountForm.kind} onChange={(e) => setAccountForm({ ...accountForm, kind: e.target.value as AccountForm['kind'] })} className={inputClass}>
              <option value="bank">حساب بنكي</option>
              <option value="wallet">محفظة إلكترونية</option>
              <option value="other">أخرى</option>
            </select>
          </Field>
          <Field label="تفاصيل (رقم الحساب، الهاتف...);">
            <input dir="ltr" value={accountForm.details} onChange={(e) => setAccountForm({ ...accountForm, details: e.target.value })} className={`${inputClass} font-mono`} />
          </Field>
          {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{error}</div>}
          <Button className="w-full" onClick={saveAccount} disabled={busy}>حفظ</Button>
        </div>
      </Modal>
    </div>
  );
}
