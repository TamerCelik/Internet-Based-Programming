/**
 * 2-Yukarı 1-Aşağı (2-up 1-down) Psikofiziksel Merdiven Algoritması (Leek, 2001)
 *
 * Kurallar:
 * - Zorluk seviyesi 1 ile 5 arasındadır (MIN_LEVEL = 1, MAX_LEVEL = 5).
 * - Doğru cevap verildiğinde:
 *   - Tepki süresi o seviyenin hedef süresi içindeyse ardışık doğru sayacı +1 artar.
 *   - Ardışık doğru sayısı 2'ye ulaştığında zorluk +1 artar (max 5) ve sayaç sıfırlanır.
 *   - Tepki süresi hedef sürenin üzerindeyse (zorlanarak doğru bilmişse) seviye korunur, sayaç 1'de kalır.
 * - Yanlış cevap verildiğinde:
 *   - Zorluk seviyesi 1 kademe düşer (min 1) ve ardışık doğru sayacı sıfırlanır.
 */

export const MIN_DIFFICULTY = 1;
export const MAX_DIFFICULTY = 5;

const TARGET_REACTION_MS_BY_LEVEL: Record<number, number> = {
  1: 12000,
  2: 10000,
  3: 8500,
  4: 7000,
  5: 6000,
};

export interface AdaptiveInput {
  currentLevel: number;
  consecutiveCorrect: number;
  isCorrect: boolean;
  reactionTimeMs: number;
}

export interface AdaptiveOutput {
  nextLevel: number;
  nextConsecutiveCorrect: number;
  adjustment: 'UP' | 'DOWN' | 'STAY';
  reason: string;
}

export function computeNextDifficulty(input: AdaptiveInput): AdaptiveOutput {
  const clampedLevel = Math.min(
    MAX_DIFFICULTY,
    Math.max(MIN_DIFFICULTY, Math.round(input.currentLevel))
  );
  const targetMs = TARGET_REACTION_MS_BY_LEVEL[clampedLevel] ?? 8500;

  if (!input.isCorrect) {
    const nextLevel = Math.max(MIN_DIFFICULTY, clampedLevel - 1);
    return {
      nextLevel,
      nextConsecutiveCorrect: 0,
      adjustment: nextLevel < clampedLevel ? 'DOWN' : 'STAY',
      reason:
        nextLevel < clampedLevel
          ? '1-down rule: incorrect answer decreased difficulty level'
          : 'Minimum difficulty level reached',
    };
  }

  // Doğru cevap verildi; tepki süresi kontrolü (mevcut ardışık seri artırılmadan korunur)
  if (input.reactionTimeMs > targetMs) {
    return {
      nextLevel: clampedLevel,
      nextConsecutiveCorrect: Math.max(0, Math.min(input.consecutiveCorrect, 1)),
      adjustment: 'STAY',
      reason: 'Correct answer but slower than target reaction time; maintaining level',
    };
  }

  const nextStreak = input.consecutiveCorrect + 1;
  if (nextStreak >= 2) {
    const nextLevel = Math.min(MAX_DIFFICULTY, clampedLevel + 1);
    return {
      nextLevel,
      nextConsecutiveCorrect: 0,
      adjustment: nextLevel > clampedLevel ? 'UP' : 'STAY',
      reason:
        nextLevel > clampedLevel
          ? '2-up rule: two consecutive fast correct answers increased difficulty'
          : 'Maximum difficulty level reached',
    };
  }

  return {
    nextLevel: clampedLevel,
    nextConsecutiveCorrect: nextStreak,
    adjustment: 'STAY',
    reason: 'First fast correct answer recorded; one more needed to level up',
  };
}

export interface AdaptiveTaskTemplate {
  category: 'ATTENTION' | 'MEMORY' | 'LOGIC' | 'LANGUAGE';
  difficultyLevel: number;
  prompt: string;
  itemCount: number;
  timeLimitSec: number;
}

export function buildTaskParameters(
  category: AdaptiveTaskTemplate['category'],
  difficultyLevel: number
): AdaptiveTaskTemplate {
  const level = Math.min(MAX_DIFFICULTY, Math.max(MIN_DIFFICULTY, difficultyLevel));
  const itemCount = 2 + level * 2; // 4, 6, 8, 10, 12 öğe
  const timeLimitSec = Math.max(15, 45 - level * 5);

  const prompts: Record<AdaptiveTaskTemplate['category'], string> = {
    ATTENTION: 'Aynı şekli veya farklı olan nesneyi bul!',
    MEMORY: 'Kartların yerini hatırla ve eşleştir!',
    LOGIC: 'Örüntüyü tamamlayan doğru parçayı seç!',
    LANGUAGE: 'Söylenen nesneyi veya resmi seç!',
  };

  return {
    category,
    difficultyLevel: level,
    prompt: prompts[category],
    itemCount,
    timeLimitSec,
  };
}
