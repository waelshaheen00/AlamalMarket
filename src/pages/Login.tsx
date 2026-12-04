import { useState, type FormEvent } from 'react';
import { ShoppingCart, Lock, User, Loader2, Users } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { AppUser, Customer } from '@/lib/supabase';
import CustomerLoginForm from '@/components/CustomerLoginForm';

export default function Login({
  onCustomerLogin,
  customerOnly = false,
}: {
  onCustomerLogin: (c: Customer) => void;
  customerOnly?: boolean;
}) {
  const [tab, setTab] = useState<'staff' | 'customer'>(customerOnly ? 'customer' : 'staff');
  const { login, settings } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const err = await login(username, password);
    if (err) setError(err);
    setBusy(false);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-emerald-950 via-emerald-900 to-teal-950">
      <div className="w-full max-w-md">
        <div className="bg-white/95 backdrop-blur rounded-3xl shadow-2xl p-8">
          <div className="flex flex-col items-center mb-8">
            {settings?.logo_url ? (
              <img src={settings.logo_url} alt="logo" className="w-20 h-20 rounded-2xl object-cover mb-4 shadow-lg" />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-emerald-600 flex items-center justify-center mb-4 shadow-lg shadow-emerald-600/30">
                <ShoppingCart size={36} className="text-white" />
              </div>
            )}
            <h1 className="text-2xl font-extrabold text-slate-800">{settings?.store_name ?? 'تطبيق المحاسبة'}</h1>
            <p className="text-slate-500 text-sm mt-1">
              {tab === 'customer' ? 'بوابة الزبائن — اطّلع على حسابك وأرسل طلب سداد' : 'سجّل الدخول للمتابعة'}
            </p>
          </div>

          {!customerOnly && (
            <div className="grid grid-cols-2 gap-1 p-1 mb-5 rounded-xl bg-slate-100 text-sm font-bold">
              <button
                type="button"
                onClick={() => setTab('staff')}
                className={`rounded-lg py-2 transition ${tab === 'staff' ? 'bg-white shadow text-emerald-700' : 'text-slate-500'}`}
              >
                الموظفون
              </button>
              <button
                type="button"
                onClick={() => setTab('customer')}
                className={`rounded-lg py-2 transition flex items-center justify-center gap-1.5 ${tab === 'customer' ? 'bg-white shadow text-emerald-700' : 'text-slate-500'}`}
              >
                <Users size={15} /> الزبائن
              </button>
            </div>
          )}

          {tab === 'customer' ? (
            <CustomerLoginForm onLogin={onCustomerLogin} />
          ) : (

          <form onSubmit={submit} className="space-y-4">
            <div className="relative">
              <User size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                dir="ltr"
                placeholder="اسم المستخدم"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-xl border border-slate-200 pr-11 pl-4 py-3 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 transition"
              />
            </div>
            <div className="relative">
              <Lock size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                dir="ltr"
                type="password"
                placeholder="كلمة المرور"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-200 pr-11 pl-4 py-3 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 transition"
              />
            </div>
            {error && (
              <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3 border border-rose-100">{error}</div>
            )}
            <button
              type="submit"
              disabled={busy || !username || !password}
              className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold py-3 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              {busy && <Loader2 size={18} className="animate-spin" />}
              تسجيل الدخول
            </button>
          </form>
          )}
        </div>
      </div>
    </div>
  );
}

export type { AppUser };
