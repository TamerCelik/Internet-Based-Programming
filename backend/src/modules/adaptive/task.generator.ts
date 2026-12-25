import crypto from 'crypto';
import { MAX_DIFFICULTY, MIN_DIFFICULTY } from './adaptive.engine';

export type TaskCategory = 'ATTENTION' | 'MEMORY' | 'LOGIC' | 'LANGUAGE';

export interface TaskOption {
  id: string;
  label: string;
  icon: string;
  color: string;
}

export interface GeneratedAdaptiveTask {
  taskId: string;
  category: TaskCategory;
  difficultyLevel: number;
  prompt: string;
  timeLimitSec: number;
  payload:
    | {
        type: 'ODD_ONE_OUT';
        targetIcon: string;
        options: TaskOption[];
        correctOptionId: string;
      }
    | {
        type: 'MEMORY_PAIRS';
        pairCount: number;
        cards: Array<{ cardId: string; pairKey: string; icon: string; color: string }>;
      }
    | {
        type: 'PATTERN_SEQUENCE';
        sequence: Array<{ icon: string; color: string }>;
        options: TaskOption[];
        correctOptionId: string;
      }
    | {
        type: 'WORD_PICTURE_MATCH';
        spokenWord: string;
        options: TaskOption[];
        correctOptionId: string;
      };
}

const SYMBOLS = [
  { key: 'star', label: 'Yıldız', icon: '⭐', color: '#F59E0B' },
  { key: 'apple', label: 'Elma', icon: '🍎', color: '#EF4444' },
  { key: 'cat', label: 'Kedi', icon: '🐱', color: '#F97316' },
  { key: 'sun', label: 'Güneş', icon: '☀️', color: '#EAB308' },
  { key: 'car', label: 'Araba', icon: '🚗', color: '#3B82F6' },
  { key: 'flower', label: 'Çiçek', icon: '🌸', color: '#EC4899' },
  { key: 'fish', label: 'Balık', icon: '🐟', color: '#06B6D4' },
  { key: 'tree', label: 'Ağaç', icon: '🌳', color: '#22C55E' },
  { key: 'balloon', label: 'Balon', icon: '🎈', color: '#E11D48' },
  { key: 'bird', label: 'Kuş', icon: '🐦', color: '#0EA5E9' },
];

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function clampLevel(level: number): number {
  return Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, Math.round(level)));
}

export function generateAdaptiveTask(
  category: TaskCategory,
  rawDifficultyLevel: number
): GeneratedAdaptiveTask {
  const difficultyLevel = clampLevel(rawDifficultyLevel);
  const taskId = crypto.randomUUID();
  const timeLimitSec = Math.max(15, 45 - difficultyLevel * 5);

  if (category === 'ATTENTION') {
    // Farklı olanı bul: zorluk arttıkça seçenek sayısı artar (4..8)
    const optionCount = Math.min(8, 3 + difficultyLevel);
    const picked = shuffle(SYMBOLS);
    const base = picked[0];
    const odd = picked[1];

    const rawOptions: TaskOption[] = [
      { id: 'opt-odd', label: odd.label, icon: odd.icon, color: odd.color },
    ];
    for (let i = 1; i < optionCount; i += 1) {
      rawOptions.push({
        id: `opt-base-${i}`,
        label: base.label,
        icon: base.icon,
        color: base.color,
      });
    }

    return {
      taskId,
      category,
      difficultyLevel,
      prompt: 'Diğerlerinden farklı olan şekli bul!',
      timeLimitSec,
      payload: {
        type: 'ODD_ONE_OUT',
        targetIcon: odd.icon,
        options: shuffle(rawOptions),
        correctOptionId: 'opt-odd',
      },
    };
  }

  if (category === 'MEMORY') {
    // Kart eşleştirme: seviye 1 -> 2 çift (4 kart), seviye 5 -> 6 çift (12 kart)
    const pairCount = Math.min(6, 1 + difficultyLevel);
    const chosen = shuffle(SYMBOLS).slice(0, pairCount);
    const cards = shuffle(
      chosen.flatMap((item) => [
        { cardId: `${item.key}-a`, pairKey: item.key, icon: item.icon, color: item.color },
        { cardId: `${item.key}-b`, pairKey: item.key, icon: item.icon, color: item.color },
      ])
    );

    return {
      taskId,
      category,
      difficultyLevel,
      prompt: 'Aynı kartları eşleştir!',
      timeLimitSec: timeLimitSec + 15,
      payload: {
        type: 'MEMORY_PAIRS',
        pairCount,
        cards,
      },
    };
  }

  if (category === 'LOGIC') {
    // Örüntü tamamlama: seviye 1-2 ABAB, seviye 3-5 ABCABC
    const picked = shuffle(SYMBOLS);
    const unitLength = difficultyLevel >= 3 ? 3 : 2;
    const unit = picked.slice(0, unitLength);
    const sequenceLength = unitLength === 2 ? 3 : 5; // Sonraki elemanı tahmin et
    const sequence = Array.from({ length: sequenceLength }, (_, idx) => {
      const sym = unit[idx % unitLength];
      return { icon: sym.icon, color: sym.color };
    });
    const expected = unit[sequenceLength % unitLength];
    const distractors = picked
      .filter((s) => s.key !== expected.key)
      .slice(0, Math.min(4, 1 + difficultyLevel));

    const options: TaskOption[] = shuffle([
      { id: 'opt-correct', label: expected.label, icon: expected.icon, color: expected.color },
      ...distractors.map((d, idx) => ({
        id: `opt-dist-${idx}`,
        label: d.label,
        icon: d.icon,
        color: d.color,
      })),
    ]);

    return {
      taskId,
      category,
      difficultyLevel,
      prompt: 'Sıradaki şekil hangisi olmalı?',
      timeLimitSec,
      payload: {
        type: 'PATTERN_SEQUENCE',
        sequence,
        options,
        correctOptionId: 'opt-correct',
      },
    };
  }

  // LANGUAGE: Kelime - görsel eşleştirme
  const optionCount = Math.min(6, 2 + difficultyLevel);
  const chosen = shuffle(SYMBOLS).slice(0, optionCount);
  const target = chosen[0];
  const options: TaskOption[] = shuffle(
    chosen.map((item) => ({
      id: item.key === target.key ? 'opt-correct' : `opt-${item.key}`,
      label: item.label,
      icon: item.icon,
      color: item.color,
    }))
  );

  return {
    taskId,
    category: 'LANGUAGE',
    difficultyLevel,
    prompt: `"${target.label}" hangisi? Dokun!`,
    timeLimitSec,
    payload: {
      type: 'WORD_PICTURE_MATCH',
      spokenWord: target.label,
      options,
      correctOptionId: 'opt-correct',
    },
  };
}

/**
 * Ebeveyn meşgulken (Akıllı Bekleme Modu) çocuğu hayal kırıklığına uğratmamak için
 * düşük stresli, hızlı tamamlanabilir mini dikkat/hafıza görevi üretir.
 */
export function generateSmartWaitMiniTask(currentDifficultyLevel: number): GeneratedAdaptiveTask {
  const safeLevel = Math.max(MIN_DIFFICULTY, Math.min(3, currentDifficultyLevel));
  const categories: TaskCategory[] = ['ATTENTION', 'MEMORY', 'LANGUAGE'];
  const selectedCategory = categories[crypto.randomInt(0, categories.length)];
  return generateAdaptiveTask(selectedCategory, safeLevel);
}
