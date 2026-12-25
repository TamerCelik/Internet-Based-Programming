import { useEffect } from 'react';

const PARTICLES = ['🎉', '⭐', '🌟', '✨', '🎈', '💛', '💚', '🦋'];

export function ConfettiBurst(props: { active: boolean; onDone: () => void }) {
  const { active, onDone } = props;

  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(onDone, 1800);
    return () => clearTimeout(timer);
  }, [active, onDone]);

  if (!active) return null;

  return (
    <div
      data-testid="confetti-burst"
      aria-live="polite"
      className="pointer-events-none fixed inset-0 z-40 flex items-start justify-center overflow-hidden pt-16"
    >
      <div className="flex gap-4 rounded-full bg-amber-100/95 px-6 py-3 text-3xl shadow-xl border-2 border-amber-300 animate-bounce">
        {PARTICLES.map((emoji, idx) => (
          <span key={idx}>{emoji}</span>
        ))}
      </div>
    </div>
  );
}
