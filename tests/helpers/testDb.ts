import { prisma, resetInMemoryStore } from '../../backend/src/config/prisma';

export async function clearTestDatabase(): Promise<void> {
  if (process.env.USE_IN_MEMORY_DB === 'true') {
    resetInMemoryStore();
    return;
  }

  // Real PostgreSQL cleanup in foreign-key dependency order
  await prisma.callLog.deleteMany();
  await prisma.gameSession.deleteMany();
  await prisma.screenTimeRule.deleteMany();
  await prisma.approvedContact.deleteMany();
  await prisma.pairingCode.deleteMany();
  await prisma.child.deleteMany();
  await prisma.parent.deleteMany();
}

export async function disconnectTestDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export { prisma };
