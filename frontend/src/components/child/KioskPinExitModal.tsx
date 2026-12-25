import { useState } from 'react';
import { authApi } from '../../api/platformApi';

export function KioskPinExitModal(props: {
  parentToken: string | null;
  onClose: () => void;
  onVerifiedExit: () => void;
}) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const handleVerify = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!/^\d{4}$/.test(pin)) {
      setError('Lütfen 4 haneli ebeveyn PIN kodunu girin.');
      return;
    }

    setChecking(true);
    setError(null);
    try {
      if (props.parentToken) {
        await authApi.verifyPin(props.parentToken, pin);
      }
      props.onVerifiedExit();
    } catch {
      setError('Hatalı PIN kodu! Çocuk Kiosk kilidi aktif.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      data-testid="kiosk-pin-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
    >
      <form
        onSubmit={handleVerify}
        className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl"
      >
        <h3 className="text-xl font-extrabold text-slate-900">Ebeveyn Kiosk Kilidi</h3>
        <p className="mt-1 text-sm text-slate-600">
          Çocuk modundan çıkmak için 4 haneli ebeveyn PIN kodunu girin.
        </p>

        <input
          type="password"
          inputMode="numeric"
          maxLength={4}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder="••••"
          data-testid="kiosk-pin-input"
          className="mt-4 w-full rounded-2xl border-2 border-slate-300 px-4 py-3 text-center text-2xl tracking-widest focus:border-teal-600 focus:outline-none"
        />

        {error && <p className="mt-2 text-sm font-semibold text-rose-600">{error}</p>}

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={props.onClose}
            className="min-h-[56px] rounded-2xl bg-slate-200 font-bold text-slate-800 hover:bg-slate-300"
          >
            Vazgeç
          </button>
          <button
            type="submit"
            disabled={checking}
            data-testid="kiosk-pin-submit"
            className="min-h-[56px] rounded-2xl bg-teal-700 font-bold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            {checking ? 'Kontrol...' : 'Kilidi Aç'}
          </button>
        </div>
      </form>
    </div>
  );
}
