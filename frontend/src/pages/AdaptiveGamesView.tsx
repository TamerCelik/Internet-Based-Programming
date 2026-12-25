import { useCallback, useEffect, useRef, useState } from 'react';
import { adaptiveApi } from '../api/platformApi';
import { AdaptiveTask, GameCategory } from '../api/types';
import { ConfettiBurst } from '../components/child/ConfettiBurst';
import {
  playGentleTryAgain,
  playLevelUpFanfare,
  playSuccessChime,
} from '../utils/soundEffects';

const CATEGORIES: Array<{ id: GameCategory; title: string; emoji: string }> = [
  { id: 'ATTENTION', title: 'Dikkat', emoji: '🎯' },
  { id: 'MEMORY', title: 'Hafıza', emoji: '🧠' },
  { id: 'LOGIC', title: 'Mantık', emoji: '🧩' },
  { id: 'LANGUAGE', title: 'Dil', emoji: '🗣️' },
];

const CATEGORY_PUZZLES: Record<
  GameCategory,
  { question: string; correct: string; distractors: string[] }
> = {
  ATTENTION: {
    question: 'Diğerlerinden FARKLI olan sembolü bul!',
    correct: '🌟',
    distractors: ['⚪', '⚪', '⚪', '⚪', '⚪'],
  },
  MEMORY: {
    question: 'Az önce gösterilen anahtar sembolü seç: 🐬',
    correct: '🐬',
    distractors: ['🐘', '🦒', '🦊', '🐧', '🐢'],
  },
  LOGIC: {
    question: 'Örüntüyü tamamla: 🍎 → 🍌 → 🍎 → ?',
    correct: '🍌',
    distractors: ['🍇', '🍉', '🍓', '🍒', '🥝'],
  },
  LANGUAGE: {
    question: '"KİTAP" kelimesine karşılık gelen resmi seç!',
    correct: '📚',
    distractors: ['🚲', '⚽', '🎸', '⏰', '☂️'],
  },
};

export function AdaptiveGamesView(props: {
  deviceToken: string;
  initialLevel: number;
  onLevelChanged: (nextLevel: number) => void;
}) {
  const { deviceToken, initialLevel, onLevelChanged } = props;
  const [category, setCategory] = useState<GameCategory>('ATTENTION');
  const [task, setTask] = useState<AdaptiveTask | null>(null);
  const [level, setLevel] = useState(initialLevel);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const startedAtRef = useRef<number>(performance.now());

  const loadNextTask = useCallback(
    async (cat: GameCategory) => {
      const res = await adaptiveApi.nextTask(deviceToken, cat);
      setTask(res.task);
      setLevel(res.task.difficultyLevel);
      startedAtRef.current = performance.now();
    },
    [deviceToken]
  );

  useEffect(() => {
    void loadNextTask(category);
  }, [category, loadNextTask]);

  const handleAnswer = async (isCorrect: boolean) => {
    if (submitting) return;
    setSubmitting(true);
    const reactionTimeMs = Math.min(
      60000,
      Math.max(150, Math.round(performance.now() - startedAtRef.current))
    );

    try {
      const res = await adaptiveApi.submitResult(deviceToken, {
        category,
        isCorrect,
        reactionTimeMs,
      });
      setLevel(res.child.currentDifficultyLevel);
      onLevelChanged(res.child.currentDifficultyLevel);
      setTask(res.nextTask);
      startedAtRef.current = performance.now();

      if (res.adaptive.adjustment === 'UP') {
        playLevelUpFanfare();
        setCelebrating(true);
        setFeedback(`Harika! Seviye ${res.adaptive.nextLevel}'e yükseldin! (${reactionTimeMs} ms)`);
      } else if (res.adaptive.adjustment === 'DOWN') {
        playGentleTryAgain();
        setFeedback(`Sorun değil! Seviye ${res.adaptive.nextLevel} ile devam edelim.`);
      } else {
        if (isCorrect) {
          playSuccessChime();
        } else {
          playGentleTryAgain();
        }
        setFeedback(
          isCorrect
            ? `Doğru cevap! (${reactionTimeMs} ms) — Seri: ${res.adaptive.nextConsecutiveCorrect}/2`
            : 'Tekrar deneyelim!'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const puzzle = CATEGORY_PUZZLES[category];
  const optionCount = Math.min(6, Math.max(2, Math.floor((task?.itemCount ?? 4) / 2)));
  const options = [puzzle.correct, ...puzzle.distractors.slice(0, optionCount - 1)];

  return (
    <div data-testid="adaptive-games-view" className="space-y-5">
      <ConfettiBurst active={celebrating} onDone={() => setCelebrating(false)} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            data-testid={`game-cat-${cat.id}`}
            onClick={() => {
              setFeedback(null);
              setCategory(cat.id);
            }}
            className={`min-h-[72px] min-w-[72px] rounded-2xl p-3 text-lg font-extrabold shadow transition flex items-center justify-center gap-2 ${
              category === cat.id
                ? 'bg-teal-700 text-white scale-[1.02]'
                : 'bg-white text-slate-800 hover:bg-teal-50'
            }`}
          >
            <span className="text-2xl">{cat.emoji}</span>
            <span>{cat.title}</span>
          </button>
        ))}
      </div>

      <div className="rounded-3xl bg-white p-6 shadow-md border-2 border-teal-100">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            data-testid="adaptive-current-level"
            className="rounded-full bg-teal-100 px-4 py-1.5 text-sm font-extrabold text-teal-900"
          >
            Zorluk Seviyesi: {level} / 5 (2-Yukarı 1-Aşağı)
          </span>
          {task && (
            <span className="text-sm font-semibold text-slate-500">
              Hedef Süre: {task.timeLimitSec} sn
            </span>
          )}
        </div>

        <h3 className="mt-4 text-xl font-extrabold text-slate-900">
          {task?.prompt ?? 'Görev yükleniyor...'}
        </h3>
        <p className="mt-1 text-base font-medium text-slate-700">{puzzle.question}</p>

        <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-4">
          {options.map((symbol, idx) => {
            const isCorrect = symbol === puzzle.correct && idx === 0;
            return (
              <button
                key={`${symbol}-${idx}`}
                type="button"
                disabled={submitting}
                data-testid={isCorrect ? 'adaptive-option-correct' : `adaptive-option-wrong-${idx}`}
                onClick={() => handleAnswer(isCorrect)}
                className="min-h-[84px] min-w-[84px] rounded-2xl bg-amber-50 border-2 border-amber-200 text-4xl shadow-sm hover:bg-amber-100 active:scale-95 transition"
              >
                {symbol}
              </button>
            );
          })}
        </div>

        {feedback && (
          <div
            data-testid="adaptive-feedback"
            className="mt-5 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 text-center font-bold text-emerald-900"
          >
            {feedback}
          </div>
        )}
      </div>
    </div>
  );
}
