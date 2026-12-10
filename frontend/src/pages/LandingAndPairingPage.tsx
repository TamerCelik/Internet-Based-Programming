import { useState } from 'react';
import { authApi, pairingApi } from '../api/platformApi';
import { ChildProfile, ParentProfile } from '../api/types';

export function LandingAndPairingPage(props: {
  onParentAuthenticated: (token: string, parent: ParentProfile) => void;
  onChildPaired: (deviceToken: string, child: ChildProfile) => void;
}) {
  const [portalMode, setPortalMode] = useState<'PARENT' | 'CHILD_PAIR'>('PARENT');
  const [authMode, setAuthMode] = useState<'LOGIN' | 'REGISTER'>('REGISTER');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('1234');
  const [displayName, setDisplayName] = useState('');
  const [kvkkConsent, setKvkkConsent] = useState(true);
  const [pairingCode, setPairingCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleParentSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (authMode === 'REGISTER') {
        if (!kvkkConsent) {
          setError('KVKK açık rıza onayı zorunludur.');
          return;
        }
        const res = await authApi.register({
          email,
          password,
          pin,
          displayName,
          kvkkConsent: true,
        });
        props.onParentAuthenticated(res.token, res.parent);
      } else {
        const res = await authApi.login({ email, password });
        props.onParentAuthenticated(res.token, res.parent);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'İşlem başarısız.');
    } finally {
      setBusy(false);
    }
  };

  const handleChildClaim = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await pairingApi.claimCode(pairingCode.trim());
      props.onChildPaired(res.deviceToken, res.child);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Eşleştirme kodu geçersiz veya süresi dolmuş.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900 flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 sm:p-8 shadow-2xl">
        <div className="text-center">
          <span className="inline-block rounded-full bg-teal-100 px-4 py-1 text-xs font-extrabold uppercase tracking-wider text-teal-900">
            TÜBİTAK 2209-A Güvenli İletişim & Gelişim
          </span>
          <h1 className="mt-3 text-2xl font-extrabold text-slate-900">
            Tek Tıkla Ebeveyn-Çocuk Platformu
          </h1>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl bg-slate-100 p-1.5">
          <button
            type="button"
            data-testid="tab-parent-portal"
            onClick={() => {
              setError(null);
              setPortalMode('PARENT');
            }}
            className={`min-h-[56px] rounded-xl font-bold transition ${
              portalMode === 'PARENT' ? 'bg-white text-teal-900 shadow' : 'text-slate-600'
            }`}
          >
            👨‍👩‍👧 Ebeveyn Paneli
          </button>
          <button
            type="button"
            data-testid="tab-child-pairing"
            onClick={() => {
              setError(null);
              setPortalMode('CHILD_PAIR');
            }}
            className={`min-h-[56px] rounded-xl font-bold transition ${
              portalMode === 'CHILD_PAIR' ? 'bg-white text-teal-900 shadow' : 'text-slate-600'
            }`}
          >
            📱 Çocuk Cihazı Eşleştir
          </button>
        </div>

        {error && (
          <div
            data-testid="auth-error-banner"
            className="mt-4 rounded-2xl bg-rose-50 border border-rose-200 p-3 text-sm font-semibold text-rose-700"
          >
            {error}
          </div>
        )}

        {portalMode === 'PARENT' ? (
          <form onSubmit={handleParentSubmit} className="mt-5 space-y-4">
            <div className="flex justify-center gap-4 text-sm font-bold">
              <button
                type="button"
                data-testid="switch-to-register"
                onClick={() => setAuthMode('REGISTER')}
                className={authMode === 'REGISTER' ? 'text-teal-700 underline' : 'text-slate-500'}
              >
                Yeni Ebeveyn Kaydı
              </button>
              <button
                type="button"
                data-testid="switch-to-login"
                onClick={() => setAuthMode('LOGIN')}
                className={authMode === 'LOGIN' ? 'text-teal-700 underline' : 'text-slate-500'}
              >
                Mevcut Hesapla Giriş
              </button>
            </div>

            {authMode === 'REGISTER' && (
              <input
                type="text"
                required
                placeholder="Görünen Ad (örn: Anne)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                data-testid="input-display-name"
                className="w-full rounded-2xl border border-slate-300 px-4 py-3"
              />
            )}

            <input
              type="email"
              required
              placeholder="E-posta adresi"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              data-testid="input-email"
              className="w-full rounded-2xl border border-slate-300 px-4 py-3"
            />

            <input
              type="password"
              required
              minLength={8}
              placeholder="Şifre (en az 8 karakter)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="input-password"
              className="w-full rounded-2xl border border-slate-300 px-4 py-3"
            />

            {authMode === 'REGISTER' && (
              <>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  required
                  placeholder="4 Haneli Çocuk Kiosk Çıkış PIN'i"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  data-testid="input-pin"
                  className="w-full rounded-2xl border border-slate-300 px-4 py-3"
                />
                <label className="flex items-start gap-2.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={kvkkConsent}
                    onChange={(e) => setKvkkConsent(e.target.checked)}
                    data-testid="checkbox-kvkk"
                    className="mt-0.5 h-5 w-5 accent-teal-700"
                  />
                  <span>
                    <strong>KVKK Açık Rıza:</strong> Ses/görüntü kaydı tutulmadığını, yalnızca minimum gelişim ve güvenli eşleştirme verisinin işlendiğini onaylıyorum.
                  </span>
                </label>
              </>
            )}

            <button
              type="submit"
              disabled={busy}
              data-testid="submit-parent-auth"
              className="min-h-[60px] w-full rounded-2xl bg-teal-700 text-lg font-extrabold text-white shadow hover:bg-teal-800 disabled:opacity-50"
            >
              {busy ? 'İşleniyor...' : authMode === 'REGISTER' ? 'Hesap Oluştur' : 'Giriş Yap'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleChildClaim} className="mt-6 space-y-4 text-center">
            <p className="text-sm font-medium text-slate-600">
              Ebeveyn panelinden üretilen <strong>6 haneli tek kullanımlık kodu</strong> girin:
            </p>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              placeholder="000000"
              value={pairingCode}
              onChange={(e) => setPairingCode(e.target.value.replace(/\D/g, ''))}
              data-testid="input-pairing-code"
              className="w-full rounded-2xl border-2 border-teal-400 px-4 py-4 text-center text-3xl font-extrabold tracking-[0.4em]"
            />
            <button
              type="submit"
              disabled={busy || pairingCode.length !== 6}
              data-testid="submit-claim-code"
              className="min-h-[68px] w-full rounded-2xl bg-amber-500 text-xl font-extrabold text-slate-950 shadow hover:bg-amber-400 disabled:opacity-50"
            >
              🚀 Çocuk Kiosk Ekranını Başlat
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
