import bcrypt from 'bcryptjs';
import { CallStatus, GameCategory } from '@prisma/client';
import { prisma } from '../src/config/prisma';

async function main(): Promise<void> {
  console.log('[Seed] Initializing demo data for development and testing...');

  const [passwordHash, pinHash] = await Promise.all([
    bcrypt.hash('DemoPass123!', 10),
    bcrypt.hash('1234', 10),
  ]);

  const mother = await prisma.parent.upsert({
    where: { email: 'anne@example.com' },
    update: {},
    create: {
      email: 'anne@example.com',
      passwordHash,
      pinHash,
      displayName: 'Anne',
      kvkkConsentAt: new Date(),
    },
  });

  const father = await prisma.parent.upsert({
    where: { email: 'baba@example.com' },
    update: {},
    create: {
      email: 'baba@example.com',
      passwordHash,
      pinHash,
      displayName: 'Baba',
      kvkkConsentAt: new Date(),
    },
  });

  const existingChild = await prisma.child.findFirst({
    where: { parentId: mother.id, nickname: 'Ali' },
  });

  const child =
    existingChild ??
    (await prisma.child.create({
      data: {
        parentId: mother.id,
        nickname: 'Ali',
        ageGroup: '6-8',
        currentDifficultyLevel: 2,
        consecutiveCorrect: 1,
        screenTimeRule: {
          create: {
            dailyLimitMinutes: 45,
            usedTodayMinutes: 15,
            bonusMinutesEarned: 0,
          },
        },
        approvedContacts: {
          create: [
            { targetParentId: mother.id, displayName: 'Anne', isActive: true },
            { targetParentId: father.id, displayName: 'Baba', isActive: true },
          ],
        },
      },
    }));

  const sessionCount = await prisma.gameSession.count({ where: { childId: child.id } });
  if (sessionCount === 0) {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    await prisma.gameSession.createMany({
      data: [
        { childId: child.id, category: GameCategory.ATTENTION, difficultyLevel: 1, isCorrect: true, reactionTimeMs: 4200, createdAt: new Date(now - 5 * dayMs) },
        { childId: child.id, category: GameCategory.ATTENTION, difficultyLevel: 1, isCorrect: true, reactionTimeMs: 3800, createdAt: new Date(now - 5 * dayMs + 60000) },
        { childId: child.id, category: GameCategory.MEMORY, difficultyLevel: 2, isCorrect: false, reactionTimeMs: 6500, createdAt: new Date(now - 3 * dayMs) },
        { childId: child.id, category: GameCategory.LOGIC, difficultyLevel: 1, isCorrect: true, reactionTimeMs: 4100, createdAt: new Date(now - 2 * dayMs) },
        { childId: child.id, category: GameCategory.LANGUAGE, difficultyLevel: 2, isCorrect: true, reactionTimeMs: 2900, createdAt: new Date(now - 1 * dayMs) },
      ],
    });
  }

  const callCount = await prisma.callLog.count({ where: { childId: child.id } });
  if (callCount === 0) {
    await prisma.callLog.createMany({
      data: [
        {
          childId: child.id,
          parentId: mother.id,
          status: CallStatus.COMPLETED,
          setupDurationMs: 1180,
          startedAt: new Date(Date.now() - 3600_000),
          endedAt: new Date(Date.now() - 3000_000),
        },
        {
          childId: child.id,
          parentId: father.id,
          status: CallStatus.BUSY,
          setupDurationMs: null,
          startedAt: new Date(Date.now() - 1800_000),
          endedAt: new Date(Date.now() - 1795_000),
        },
      ],
    });
  }

  console.log('[Seed] Done! Demo parent login: anne@example.com / DemoPass123! (PIN: 1234)');
}

main()
  .catch((err) => {
    console.error('[Seed] Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
