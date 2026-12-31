import crypto from 'crypto';
import { prisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';

const ALL_CATEGORIES = ['ATTENTION', 'MEMORY', 'LOGIC', 'LANGUAGE'] as const;
type CategoryKey = (typeof ALL_CATEGORIES)[number];

const PEDAGOGICAL_TIPS: Record<CategoryKey, string> = {
  ATTENTION: 'Görsel dikkat için günde 5 dakika farklı olanı bulma ve kısa odak oyunları önerilir.',
  MEMORY: 'Görsel-uzamsal hafızayı güçlendirmek için görüşme içi kart eşleştirme etkinliğini artırın.',
  LOGIC: 'Örüntü tamamlama ve sıralama görevleriyle mantıksal akıl yürütme desteklenebilir.',
  LANGUAGE: 'Etkileşimli ortak hikâye okuma ve kelime-nesne eşleştirme kelime dağarcığını hızla geliştirir.',
};

async function requireOwnedChild(childId: string, parentId: string) {
  const child = await prisma.child.findFirst({
    where: { id: childId, parentId },
    include: { screenTimeRule: true },
  });
  if (!child) {
    throw new AppError('Child not found or access denied', 404);
  }
  return child;
}

export async function getChildAnalyticsDashboard(childId: string, parentId: string) {
  const child = await requireOwnedChild(childId, parentId);
  const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);

  const [sessions, callLogs] = await Promise.all([
    prisma.gameSession.findMany({
      where: { childId, createdAt: { gte: fourteenDaysAgo } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.callLog.findMany({
      where: { childId, startedAt: { gte: fourteenDaysAgo } },
      orderBy: { startedAt: 'desc' },
    }),
  ]);

  const totalSessions = sessions.length;
  const correctCount = sessions.filter((s) => s.isCorrect).length;
  const accuracyRate =
    totalSessions > 0 ? Number(((correctCount / totalSessions) * 100).toFixed(1)) : 0;
  const avgReactionTimeMs =
    totalSessions > 0
      ? Math.round(sessions.reduce((acc, s) => acc + s.reactionTimeMs, 0) / totalSessions)
      : 0;

  const categoryStats: Record<
    string,
    { total: number; correct: number; accuracyRate: number; avgReactionTimeMs: number }
  > = {};

  for (const session of sessions) {
    if (!categoryStats[session.category]) {
      categoryStats[session.category] = { total: 0, correct: 0, accuracyRate: 0, avgReactionTimeMs: 0 };
    }
    const stat = categoryStats[session.category];
    stat.total += 1;
    if (session.isCorrect) stat.correct += 1;
    stat.avgReactionTimeMs += session.reactionTimeMs;
  }

  for (const key of Object.keys(categoryStats)) {
    const stat = categoryStats[key];
    stat.accuracyRate = Number(((stat.correct / stat.total) * 100).toFixed(1));
    stat.avgReactionTimeMs = Math.round(stat.avgReactionTimeMs / stat.total);
  }

  const dailyMap = new Map<
    string,
    { date: string; total: number; correct: number; reactionSum: number; avgDifficultySum: number }
  >();

  for (const s of sessions) {
    const date = s.createdAt.toISOString().slice(0, 10);
    const entry = dailyMap.get(date) ?? {
      date,
      total: 0,
      correct: 0,
      reactionSum: 0,
      avgDifficultySum: 0,
    };
    entry.total += 1;
    if (s.isCorrect) entry.correct += 1;
    entry.reactionSum += s.reactionTimeMs;
    entry.avgDifficultySum += s.difficultyLevel;
    dailyMap.set(date, entry);
  }

  const developmentCurve = Array.from(dailyMap.values()).map((d) => ({
    date: d.date,
    tasksCompleted: d.total,
    accuracyRate: Number(((d.correct / d.total) * 100).toFixed(1)),
    avgReactionTimeMs: Math.round(d.reactionSum / d.total),
    avgDifficultyLevel: Number((d.avgDifficultySum / d.total).toFixed(2)),
  }));

  const setupSamples = callLogs
    .map((c) => c.setupDurationMs)
    .filter((v): v is number => typeof v === 'number');
  const avgCallSetupMs =
    setupSamples.length > 0
      ? Math.round(setupSamples.reduce((a, b) => a + b, 0) / setupSamples.length)
      : null;

  return {
    child: {
      id: child.id,
      nickname: child.nickname,
      ageGroup: child.ageGroup,
      currentDifficultyLevel: child.currentDifficultyLevel,
    },
    summary: {
      totalTasksLast14Days: totalSessions,
      accuracyRate,
      avgReactionTimeMs,
      totalCallsLast14Days: callLogs.length,
      avgCallSetupMs,
    },
    categoryStats,
    developmentCurve,
    screenTime: child.screenTimeRule,
  };
}

export async function getChildRecommendations(childId: string, parentId: string) {
  const dashboard = await getChildAnalyticsDashboard(childId, parentId);
  const playedEntries = Object.entries(dashboard.categoryStats);

  let strongestCategory: CategoryKey | null = null;
  let focusCategory: CategoryKey = 'ATTENTION';

  if (playedEntries.length > 0) {
    playedEntries.sort((a, b) => b[1].accuracyRate - a[1].accuracyRate);
    strongestCategory = playedEntries[0][0] as CategoryKey;
    const unplayed = ALL_CATEGORIES.find((c) => !dashboard.categoryStats[c]);
    focusCategory = (unplayed ?? playedEntries[playedEntries.length - 1][0]) as CategoryKey;
  }

  // Tepki süresi iyileşme yüzdesi (ilk gün vs son gün karşılaştırması)
  let reactionTimeImprovementPct: number | null = null;
  if (dashboard.developmentCurve.length >= 2) {
    const first = dashboard.developmentCurve[0].avgReactionTimeMs;
    const latest = dashboard.developmentCurve[dashboard.developmentCurve.length - 1].avgReactionTimeMs;
    if (first > 0) {
      reactionTimeImprovementPct = Number((((first - latest) / first) * 100).toFixed(1));
    }
  }

  return {
    childId: dashboard.child.id,
    currentDifficultyLevel: dashboard.child.currentDifficultyLevel,
    strongestCategory,
    focusCategory,
    recommendedDailyCategory: focusCategory,
    reactionTimeImprovementPct,
    pedagogicalTip: PEDAGOGICAL_TIPS[focusCategory],
  };
}

export async function getAnonymizedPilotExport(childId: string, parentId: string) {
  const child = await requireOwnedChild(childId, parentId);
  const childHash = crypto.createHash('sha256').update(child.id).digest('hex').slice(0, 12);

  const [sessions, callLogs] = await Promise.all([
    prisma.gameSession.findMany({
      where: { childId: child.id },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.callLog.findMany({
      where: { childId: child.id },
      orderBy: { startedAt: 'asc' },
    }),
  ]);

  return {
    kvkkNotice: 'Anonymized research export — no PII, audio, or video included.',
    participantHash: childHash,
    ageGroup: child.ageGroup,
    exportedAt: new Date().toISOString(),
    gameSessions: sessions.map((s) => ({
      category: s.category,
      difficultyLevel: s.difficultyLevel,
      isCorrect: s.isCorrect,
      reactionTimeMs: s.reactionTimeMs,
      timestamp: s.createdAt.toISOString(),
    })),
    callMetrics: callLogs.map((c) => ({
      status: c.status,
      setupDurationMs: c.setupDurationMs,
      startedAt: c.startedAt.toISOString(),
      endedAt: c.endedAt ? c.endedAt.toISOString() : null,
    })),
  };
}
