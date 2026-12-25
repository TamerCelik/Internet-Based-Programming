import { describe, expect, it } from 'vitest';
import {
  buildTaskParameters,
  computeNextDifficulty,
  MAX_DIFFICULTY,
  MIN_DIFFICULTY,
} from '../../backend/src/modules/adaptive/adaptive.engine';

describe('2-Up 1-Down Adaptive Difficulty Engine (Leek, 2001)', () => {
  it('records first fast correct answer without changing difficulty level', () => {
    const out = computeNextDifficulty({
      currentLevel: 2,
      consecutiveCorrect: 0,
      isCorrect: true,
      reactionTimeMs: 4200,
    });

    expect(out.nextLevel).toBe(2);
    expect(out.nextConsecutiveCorrect).toBe(1);
    expect(out.adjustment).toBe('STAY');
  });

  it('increases difficulty by +1 after two consecutive fast correct answers (2-up rule)', () => {
    const out = computeNextDifficulty({
      currentLevel: 2,
      consecutiveCorrect: 1,
      isCorrect: true,
      reactionTimeMs: 5000,
    });

    expect(out.nextLevel).toBe(3);
    expect(out.nextConsecutiveCorrect).toBe(0);
    expect(out.adjustment).toBe('UP');
  });

  it('decreases difficulty by -1 immediately on an incorrect answer (1-down rule)', () => {
    const out = computeNextDifficulty({
      currentLevel: 4,
      consecutiveCorrect: 1,
      isCorrect: false,
      reactionTimeMs: 3100,
    });

    expect(out.nextLevel).toBe(3);
    expect(out.nextConsecutiveCorrect).toBe(0);
    expect(out.adjustment).toBe('DOWN');
  });

  it('never drops below MIN_DIFFICULTY (1) on repeated incorrect answers', () => {
    const out = computeNextDifficulty({
      currentLevel: MIN_DIFFICULTY,
      consecutiveCorrect: 0,
      isCorrect: false,
      reactionTimeMs: 9000,
    });

    expect(out.nextLevel).toBe(1);
    expect(out.nextConsecutiveCorrect).toBe(0);
    expect(out.adjustment).toBe('STAY');
  });

  it('never exceeds MAX_DIFFICULTY (5) even after two fast correct answers at level 5', () => {
    const out = computeNextDifficulty({
      currentLevel: MAX_DIFFICULTY,
      consecutiveCorrect: 1,
      isCorrect: true,
      reactionTimeMs: 3000,
    });

    expect(out.nextLevel).toBe(5);
    expect(out.nextConsecutiveCorrect).toBe(0);
    expect(out.adjustment).toBe('STAY');
  });

  it('preserves zero streak when correct answer is slower than level target (BUG-05 regression)', () => {
    const out = computeNextDifficulty({
      currentLevel: 3, // target = 8500ms
      consecutiveCorrect: 0,
      isCorrect: true,
      reactionTimeMs: 11200,
    });

    expect(out.nextLevel).toBe(3);
    expect(out.nextConsecutiveCorrect).toBe(0);
    expect(out.adjustment).toBe('STAY');
  });

  it('keeps existing streak of 1 without advancing level when second answer is too slow', () => {
    const out = computeNextDifficulty({
      currentLevel: 3, // target = 8500ms
      consecutiveCorrect: 1,
      isCorrect: true,
      reactionTimeMs: 9100,
    });

    expect(out.nextLevel).toBe(3);
    expect(out.nextConsecutiveCorrect).toBe(1);
    expect(out.adjustment).toBe('STAY');
  });

  it('clamps out-of-range input levels safely and builds valid task templates for all categories', () => {
    const clamped = computeNextDifficulty({
      currentLevel: 99,
      consecutiveCorrect: 0,
      isCorrect: false,
      reactionTimeMs: 5000,
    });
    expect(clamped.nextLevel).toBe(4);

    const categories = ['ATTENTION', 'MEMORY', 'LOGIC', 'LANGUAGE'] as const;
    for (const category of categories) {
      const l1 = buildTaskParameters(category, 1);
      const l5 = buildTaskParameters(category, 5);

      expect(l1.itemCount).toBe(4);
      expect(l1.timeLimitSec).toBe(40);
      expect(l5.itemCount).toBe(12);
      expect(l5.timeLimitSec).toBe(20);
      expect(l1.prompt.length).toBeGreaterThan(5);
    }
  });
});
