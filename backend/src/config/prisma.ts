import { PrismaClient } from '@prisma/client';
import { createInMemoryPrismaClient } from './inMemoryPrisma';
import { resetInMemoryStore } from './inMemoryStore';

const useInMemory = process.env.USE_IN_MEMORY_DB === 'true';

export const prisma: PrismaClient = useInMemory
  ? createInMemoryPrismaClient()
  : new PrismaClient();

export { resetInMemoryStore };
