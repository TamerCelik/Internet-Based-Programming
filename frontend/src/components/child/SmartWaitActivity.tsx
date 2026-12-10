import { useState } from 'react';

const SHAPES = [
  { id: 'star', icon: '⭐', label: 'Yıldız' },
  { id: 'sun', icon: '☀️', label: 'Güneş' },
  { id: 'heart', icon: '💚', label: 'Yeşil Kalp' },
  { id: 'cloud', icon: '☁️', label: 'Bulut' },
];

export function SmartWaitActivity(props: { onBackToKiosk: () => void }) {
  const [targetIdx, setTargetIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState('Ebeveynin şu an kısa bir işte! Gel birlikte yıldızı bulalım.');

  const target = SHAPES[targetIdx];

  const handlePick = (pickedId: string) => {
    if (pickedId === target.id) {
      const nextIdx = (targetIdx + 1) % SHAPES.length;
      setScore((s) => s + 1);
      setTargetIdx(nextIdx);
      setFeedback(`Harika! Şimdi ${SHAPES[nextIdx].label} şekline dokun!`);
    } else {
      setFeedback(`Tekrar dene! ${target.label} (${target.icon}) nerede?`);
    }
  };

  return (
    <div
      data-testid="smart-wait-mode"
      className="mx-auto max-w-2xl rounded-3xl bg-amber-50 border-4 border-amber-300 p-6 text-center shadow-lg"
    >
      <div className="mb-2 text-5xl">🧸</div>
      <h2 className="text-2xl font-extrabold text-amber-900">Akıllı Bekleme Modu</h2>
      <p className="mt-2 text-lg font-medium text-amber-800">{feedback}</p>
      <p className="mt-1 text-sm font-bold text-teal-800">Toplanan Yıldız Puanı: {score}</p>

      <div className="mt-6 grid grid-cols-2 gap-4">
        {SHAPES.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`smart-wait-option-${item.id}`}
            onClick={() => handlePick(item.id)}
            className="min-h-[84px] min-w-[84px] rounded-2xl bg-white border-2 border-amber-200 text-4xl shadow hover:bg-amber-100 active:scale-95 transition flex flex-col items-center justify-center gap-1 py-3"
          >
            <span>{item.icon}</span>
            <span className="text-sm font-bold text-slate-700">{item.label}</span>
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={props.onBackToKiosk}
        className="mt-6 min-h-[68px] w-full rounded-2xl bg-teal-700 px-6 text-lg font-extrabold text-white shadow hover:bg-teal-800"
      >
        Ana Arama Ekranına Dön
      </button>
    </div>
  );
}
