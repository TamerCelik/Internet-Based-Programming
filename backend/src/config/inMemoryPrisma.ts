import {
  CallLog,
  CallStatus,
  GameSession,
  PrismaClient,
  ScreenTimeRule,
} from '@prisma/client';
import { applyIncrement, memoryStore, newUuid } from './inMemoryStore';
import { AnyObj, buildAccountDelegates, matchesWhere } from './inMemoryAccountModels';

export function createInMemoryPrismaClient(): PrismaClient {
  const client: AnyObj = {
    ...buildAccountDelegates(() => client),

    gameSession: {
      async create({ data }: AnyObj) {
        const record: GameSession = {
          id: data.id ?? newUuid(),
          childId: data.childId,
          category: data.category,
          difficultyLevel: data.difficultyLevel,
          isCorrect: data.isCorrect,
          reactionTimeMs: data.reactionTimeMs,
          createdAt: data.createdAt ?? new Date(),
        };
        memoryStore.gameSessions.set(record.id, record);
        return { ...record };
      },
      async createMany({ data }: AnyObj) {
        const items = Array.isArray(data) ? data : [data];
        for (const item of items) {
          await client.gameSession.create({ data: item });
        }
        return { count: items.length };
      },
      async count({ where }: AnyObj = {}) {
        return Array.from(memoryStore.gameSessions.values()).filter((s) =>
          matchesWhere(s, where)
        ).length;
      },
      async deleteMany({ where }: AnyObj = {}) {
        let count = 0;
        for (const [id, session] of memoryStore.gameSessions.entries()) {
          if (matchesWhere(session, where)) {
            memoryStore.gameSessions.delete(id);
            count += 1;
          }
        }
        return { count };
      },
      async findMany({ where, orderBy }: AnyObj = {}) {
        const list = Array.from(memoryStore.gameSessions.values()).filter((s) =>
          matchesWhere(s, where)
        );
        if (orderBy?.createdAt === 'asc') {
          list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        }
        return list;
      },
    },

    screenTimeRule: {
      async findUnique({ where }: AnyObj) {
        return (
          Array.from(memoryStore.screenTimeRules.values()).find(
            (r) => r.childId === where.childId || r.id === where.id
          ) ?? null
        );
      },
      async create({ data }: AnyObj) {
        const now = new Date();
        const record: ScreenTimeRule = {
          id: data.id ?? newUuid(),
          childId: data.childId,
          dailyLimitMinutes: data.dailyLimitMinutes ?? 45,
          usedTodayMinutes: data.usedTodayMinutes ?? 0,
          bonusMinutesEarned: data.bonusMinutesEarned ?? 0,
          lastResetDate: data.lastResetDate ?? now,
          updatedAt: now,
        };
        memoryStore.screenTimeRules.set(record.id, record);
        return { ...record };
      },
      async update({ where, data }: AnyObj) {
        const existing = await client.screenTimeRule.findUnique({ where });
        if (!existing) throw new Error('ScreenTimeRule not found');
        const updated: ScreenTimeRule = {
          ...existing,
          dailyLimitMinutes: data.dailyLimitMinutes ?? existing.dailyLimitMinutes,
          usedTodayMinutes:
            data.usedTodayMinutes !== undefined
              ? applyIncrement(existing.usedTodayMinutes, data.usedTodayMinutes)
              : existing.usedTodayMinutes,
          bonusMinutesEarned:
            data.bonusMinutesEarned !== undefined
              ? applyIncrement(existing.bonusMinutesEarned, data.bonusMinutesEarned)
              : existing.bonusMinutesEarned,
          lastResetDate: data.lastResetDate ?? existing.lastResetDate,
          updatedAt: new Date(),
        };
        memoryStore.screenTimeRules.set(updated.id, updated);
        return { ...updated };
      },
      async upsert({ where, update, create }: AnyObj) {
        const existing = await client.screenTimeRule.findUnique({ where });
        return existing
          ? client.screenTimeRule.update({ where, data: update })
          : client.screenTimeRule.create({ data: create });
      },
    },

    callLog: {
      async findUnique({ where }: AnyObj) {
        return memoryStore.callLogs.get(where.id) ?? null;
      },
      async create({ data }: AnyObj) {
        const record: CallLog = {
          id: data.id ?? newUuid(),
          childId: data.childId,
          parentId: data.parentId,
          status: data.status as CallStatus,
          setupDurationMs: data.setupDurationMs ?? null,
          startedAt: data.startedAt ?? new Date(),
          endedAt: data.endedAt ?? null,
        };
        memoryStore.callLogs.set(record.id, record);
        return { ...record };
      },
      async update({ where, data }: AnyObj) {
        const existing = memoryStore.callLogs.get(where.id);
        if (!existing) throw new Error('CallLog not found');
        const updated: CallLog = {
          ...existing,
          status: data.status ?? existing.status,
          setupDurationMs:
            data.setupDurationMs !== undefined ? data.setupDurationMs : existing.setupDurationMs,
          endedAt: data.endedAt !== undefined ? data.endedAt : existing.endedAt,
        };
        memoryStore.callLogs.set(updated.id, updated);
        return { ...updated };
      },
      async updateMany({ where, data }: AnyObj) {
        let count = 0;
        for (const [id, log] of memoryStore.callLogs.entries()) {
          if (matchesWhere(log, where)) {
            memoryStore.callLogs.set(id, { ...log, ...data });
            count += 1;
          }
        }
        return { count };
      },
      async createMany({ data }: AnyObj) {
        const items = Array.isArray(data) ? data : [data];
        for (const item of items) {
          await client.callLog.create({ data: item });
        }
        return { count: items.length };
      },
      async count({ where }: AnyObj = {}) {
        return Array.from(memoryStore.callLogs.values()).filter((c) => matchesWhere(c, where))
          .length;
      },
      async deleteMany({ where }: AnyObj = {}) {
        let count = 0;
        for (const [id, log] of memoryStore.callLogs.entries()) {
          if (matchesWhere(log, where)) {
            memoryStore.callLogs.delete(id);
            count += 1;
          }
        }
        return { count };
      },
      async findMany({ where, orderBy, take }: AnyObj = {}) {
        const list = Array.from(memoryStore.callLogs.values()).filter((c) =>
          matchesWhere(c, where)
        );
        if (orderBy?.startedAt === 'desc') {
          list.sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());
        } else if (orderBy?.startedAt === 'asc') {
          list.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
        }
        return typeof take === 'number' ? list.slice(0, take) : list;
      },
    },

    async $transaction(arg: unknown) {
      if (typeof arg === 'function') {
        return (arg as (tx: AnyObj) => Promise<unknown>)(client);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      throw new Error('Invalid transaction argument');
    },

    async $disconnect() {
      return;
    },
  };

  return client as unknown as PrismaClient;
}
