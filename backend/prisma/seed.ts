import bcrypt from 'bcryptjs';
import { GameCategory } from '@prisma/client';
import { prisma } from '../src/config/prisma';

async function seed(): Promise<void> {
  const [passwordHash, pinHash] = await Promise.all([
    bcrypt.hash('DemoParent123!', 10),
    bcrypt.hash('1234', 10),
  ]);

  const existing = await prisma.parent.findUnique({
    where: { email: 'demo.ebeveyn@example.com' },
  });

  if (existing) {
    console.log('[Seed] Demo parent already exists, skipping.');
    return;
  }

  const parent = await prisma.parent.create({
    data: {
      email: 'demo.ebeveyn@example.com',
      passwordHash,
      pinHash,
      displayName: 'Demo Anne',
      kvkkConsentAt: new Date(),
    },
  });

  const child = await prisma.child.create({
    data: {
      parentId: parent.id,
      nickname: 'Deniz',
      ageGroup: '6-8',
      currentDifficultyLevel: 2,
      screenTimeRule: {
        create: { dailyLimitMinutes: 45 },
      },
      approvedContacts: {
        create: {
          targetParentId: parent.id,
          displayName: 'Anne',
          isActive: true,
        },
      },
    },
  });

  await prisma.gameSession.create({
    data: {
      childId: child.id,
      category: GameCategory.ATTENTION,
      difficultyLevel: 2,
      isCorrect: true,
      reactionTimeMs: 3100,
    },
  });

  console.log(`[Seed] Created demo parent (${parent.email}) and child (${child.nickname}).`);
}

seed()
  .catch((err) => {
    console.error('[Seed] Error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
