import { useState } from 'react';

export function PositiveTransitionCard(props: {
  bonusError: string | null;
  onClaimBonus: () => Promise<boolean>;
}) {
  const [resting, setResting] = useState(false);
  const [solved, setSolved] = useState(false);

  if (resting) {
    return (
      <div
        data-testid="positive-rest-screen"
        className="mx-auto max-w-xl rounded-3xl bg-sky-900 p-8 text-center text-white shadow-xl"
      >
        <div className="text-6xl">🌙</div>
        <h2 className="mt-4 text-2xl font-extrabold">Harika Bir Gün Geçirdin!</h2>
        <p className="mt-2 text-sky-200">
          Gözlerini dinlendirme zamanı. Yarın yeni oyunlarda görüşmek üzere!
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="positive-transition-card"
      className="mx-auto max-w-xl rounded-3xl bg-emerald-50 border-4 border-emerald-300 p-6 text-center shadow-lg"
    >
      <div className="text-5xl">🌱</div>
      <h2 className="mt-2 text-2xl font-extrabold text-emerald-900">
        Pozitif Ekran Geçişi Zamanı
      </h2>
      <p className="mt-2 text-base font-medium text-emerald-800">
        Bugünkü ekran süren tamamlandı! Küçük görevi çözerek <strong>+5 dakika ek süre</strong> kazanabilir veya dinlenmeye geçebilirsin.
      </p>

      <div className="mt-5 rounded-2xl bg-white p-4 shadow-sm">
        <p className="font-bold text-slate-800">Mini Görev: Hangisi gökyüzünde uçar?</p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <button
            type="button"
            data-testid="positive-task-correct"
            onClick={async () => {
              setSolved(true);
              await props.onClaimBonus();
            }}
            className="min-h-[72px] min-w-[72px] rounded-2xl bg-emerald-600 text-xl font-extrabold text-white hover:bg-emerald-700"
          >
            🦅 Kuş (+5 dk)
          </button>
          <button
            type="button"
            onClick={() => setSolved(false)}
            className="min-h-[72px] min-w-[72px] rounded-2xl bg-slate-200 text-xl font-bold text-slate-800 hover:bg-slate-300"
          >
            🐢 Kaplumbağa
          </button>
        </div>
        {solved && props.bonusError && (
          <p className="mt-3 text-sm font-bold text-rose-600">{props.bonusError}</p>
        )}
      </div>

      <button
        type="button"
        data-testid="positive-rest-btn"
        onClick={() => setResting(true)}
        className="mt-5 min-h-[68px] w-full rounded-2xl bg-sky-800 px-6 text-lg font-extrabold text-white hover:bg-sky-900"
      >
        🌙 Şimdi Dinlenmeye Geç
      </button>
    </div>
  );
}
