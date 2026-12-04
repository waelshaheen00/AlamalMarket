import { useState, type FormEvent } from 'react';
import { User, Phone, Loader2 } from 'lucide-react';
import { supabase, normalizeName, normalizePhone, type Customer } from '@/lib/supabase';

/** تسجيل دخول الزبون: اسم المدين + رقم هاتفه (يجب أن يطابقا الحساب المسجل عند المتجر). */
export default function CustomerLoginForm({ onLogin }: { onLogin: (c: Customer) => void }) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const wantedPhone = normalizePhone(phone);
    const wantedName = normalizeName(name);
    if (!wantedName || wantedPhone.length < 5) {
      setError('أدخل اسمك ورقم هاتفك كما هما مسجلان عند المتجر');
      return;
    }
    setBusy(true);
    // نجلب فقط من يحمل أول كلمة من الاسم ثم نطابق الاسم والهاتف كاملين محليًا
    const firstWord = name.trim().split(/\s+/)[0].replace(/[%_,()]/g, '');
    const { data, error: err } = await supabase
      .from('customers')
      .select('*')
      .ilike('name', `%${firstWord}%`)
      .not('phone', 'is', null);
    setBusy(false);
    if (err) {
      setError('حدث خطأ في الاتصال، حاول مرة أخرى');
      return;
    }
    const match = (data ?? []).find(
      (c) => normalizeName(c.name) === wantedName && normalizePhone(c.phone ?? '') === wantedPhone,
    );
    if (!match) {
      setError('الاسم أو رقم الهاتف غير صحيح. تأكد من البيانات المسجلة عند المتجر.');
      return;
    }
    onLogin(match as Customer);
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="relative">
        <User size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          placeholder="اسم المدين (الاسم المسجل)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border border-slate-200 pr-11 pl-4 py-3 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 transition"
        />
      </div>
      <div className="relative">
        <Phone size={18} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          dir="ltr"
          type="tel"
          inputMode="tel"
          placeholder="رقم الهاتف"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="w-full rounded-xl border border-slate-200 pr-11 pl-4 py-3 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40 transition"
        />
      </div>
      {error && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3 border border-rose-100">{error}</div>}
      <button
        type="submit"
        disabled={busy || !name.trim() || !phone.trim()}
        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold py-3 transition-all active:scale-[0.98] flex items-center justify-center gap-2"
      >
        {busy && <Loader2 size={18} className="animate-spin" />}
        دخول الزبائن
      </button>
    </form>
  );
}
