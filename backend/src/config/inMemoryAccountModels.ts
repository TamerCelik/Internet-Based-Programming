import { ApprovedContact, Child, PairingCode, Parent } from '@prisma/client';
import { memoryStore, newUuid, pickFields } from './inMemoryStore';

export type AnyObj = Record<string, any>;

export function matchesWhere(item: AnyObj, where?: AnyObj): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (cond === undefined) continue;
    const val = item[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('gte' in cond && !(val >= cond.gte)) return false;
      if ('lt' in cond && !(val < cond.lt)) return false;
      if ('in' in cond && !cond.in.includes(val)) return false;
    } else if (val !== cond) {
      return false;
    }
  }
  return true;
}

export function hydrateChild(child: Child, include?: AnyObj): AnyObj {
  const base: AnyObj = { ...child };
  if (include?.screenTimeRule) {
    base.screenTimeRule =
      Array.from(memoryStore.screenTimeRules.values()).find((r) => r.childId === child.id) ?? null;
  }
  if (include?.approvedContacts) {
    const filterWhere =
      typeof include.approvedContacts === 'object' ? include.approvedContacts.where : undefined;
    base.approvedContacts = Array.from(memoryStore.approvedContacts.values()).filter(
      (c) => c.childId === child.id && matchesWhere(c, filterWhere)
    );
  }
  return base;
}

export function buildAccountDelegates(getClient: () => AnyObj) {
  return {
    parent: {
      async findUnique({ where, select }: AnyObj) {
        const found = Array.from(memoryStore.parents.values()).find(
          (p) => (where.id && p.id === where.id) || (where.email && p.email === where.email)
        );
        if (!found) return null;
        const result = pickFields(found as AnyObj, select);
        if (select?.children) {
          const childSelect = typeof select.children === 'object' ? select.children.select : undefined;
          result.children = Array.from(memoryStore.children.values())
            .filter((c) => c.parentId === found.id)
            .map((c) => {
              const projected = pickFields(c as AnyObj, childSelect);
              if (childSelect?._count) {
                projected._count = {
                  gameSessions: Array.from(memoryStore.gameSessions.values()).filter(
                    (s) => s.childId === c.id
                  ).length,
                  callLogs: Array.from(memoryStore.callLogs.values()).filter(
                    (l) => l.childId === c.id
                  ).length,
                  approvedContacts: Array.from(memoryStore.approvedContacts.values()).filter(
                    (ac) => ac.childId === c.id
                  ).length,
                };
              }
              return projected;
            });
        }
        return result;
      },
      async create({ data, select }: AnyObj) {
        const now = new Date();
        const record: Parent = {
          id: data.id ?? newUuid(),
          email: data.email,
          passwordHash: data.passwordHash,
          pinHash: data.pinHash,
          displayName: data.displayName,
          kvkkConsentAt: data.kvkkConsentAt ?? now,
          createdAt: now,
          updatedAt: now,
        };
        memoryStore.parents.set(record.id, record);
        return pickFields(record as AnyObj, select);
      },
      async upsert({ where, update, create }: AnyObj) {
        const existing = Array.from(memoryStore.parents.values()).find(
          (p) => (where.id && p.id === where.id) || (where.email && p.email === where.email)
        );
        if (existing) {
          const updated: Parent = { ...existing, ...update, updatedAt: new Date() };
          memoryStore.parents.set(updated.id, updated);
          return { ...updated };
        }
        return getClient().parent.create({ data: create });
      },
    },

    child: {
      async findUnique({ where, select, include }: AnyObj) {
        const found = memoryStore.children.get(where.id);
        if (!found) return null;
        return include ? hydrateChild(found, include) : pickFields(found as AnyObj, select);
      },
      async findFirst({ where, select, include }: AnyObj) {
        const found = Array.from(memoryStore.children.values()).find((c) => matchesWhere(c, where));
        if (!found) return null;
        return include ? hydrateChild(found, include) : pickFields(found as AnyObj, select);
      },
      async findMany({ where, include, orderBy }: AnyObj = {}) {
        const list = Array.from(memoryStore.children.values())
          .filter((c) => matchesWhere(c, where))
          .map((c) => (include ? hydrateChild(c, include) : { ...c }));
        if (orderBy?.createdAt === 'desc') {
          list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        }
        return list;
      },
      async create({ data, include }: AnyObj) {
        const client = getClient();
        const now = new Date();
        const child: Child = {
          id: data.id ?? newUuid(),
          parentId: data.parentId,
          nickname: data.nickname,
          ageGroup: data.ageGroup,
          currentDifficultyLevel: data.currentDifficultyLevel ?? 1,
          consecutiveCorrect: data.consecutiveCorrect ?? 0,
          deviceTokenHash: data.deviceTokenHash ?? null,
          createdAt: now,
          updatedAt: now,
        };
        memoryStore.children.set(child.id, child);
        if (data.screenTimeRule?.create) {
          await client.screenTimeRule.create({
            data: { childId: child.id, ...data.screenTimeRule.create },
          });
        }
        if (data.approvedContacts?.create) {
          const items = Array.isArray(data.approvedContacts.create)
            ? data.approvedContacts.create
            : [data.approvedContacts.create];
          for (const item of items) {
            await client.approvedContact.create({ data: { childId: child.id, ...item } });
          }
        }
        return hydrateChild(child, include);
      },
      async update({ where, data, select }: AnyObj) {
        const existing = memoryStore.children.get(where.id);
        if (!existing) throw new Error('Child not found');
        const updated: Child = { ...existing, ...data, updatedAt: new Date() };
        memoryStore.children.set(updated.id, updated);
        return pickFields(updated as AnyObj, select);
      },
    },

    pairingCode: {
      async findUnique({ where, include }: AnyObj) {
        const found = Array.from(memoryStore.pairingCodes.values()).find(
          (p) => (where.id && p.id === where.id) || (where.code && p.code === where.code)
        );
        if (!found) return null;
        const res: AnyObj = { ...found };
        if (include?.child) {
          const child = memoryStore.children.get(found.childId);
          res.child = child ? hydrateChild(child, include.child.include) : null;
        }
        return res;
      },
      async create({ data }: AnyObj) {
        const record: PairingCode = {
          id: data.id ?? newUuid(),
          parentId: data.parentId,
          childId: data.childId,
          code: data.code,
          expiresAt: data.expiresAt,
          usedAt: data.usedAt ?? null,
          createdAt: new Date(),
        };
        memoryStore.pairingCodes.set(record.id, record);
        return { ...record };
      },
      async update({ where, data }: AnyObj) {
        const existing = memoryStore.pairingCodes.get(where.id);
        if (!existing) throw new Error('PairingCode not found');
        const updated: PairingCode = { ...existing, ...data };
        memoryStore.pairingCodes.set(updated.id, updated);
        return { ...updated };
      },
      async updateMany({ where, data }: AnyObj) {
        let count = 0;
        for (const [id, item] of memoryStore.pairingCodes.entries()) {
          if (matchesWhere(item, where)) {
            memoryStore.pairingCodes.set(id, { ...item, ...data });
            count += 1;
          }
        }
        return { count };
      },
    },

    approvedContact: {
      async findFirst({ where }: AnyObj) {
        return (
          Array.from(memoryStore.approvedContacts.values()).find((c) => matchesWhere(c, where)) ??
          null
        );
      },
      async findUnique({ where, include }: AnyObj) {
        let found: ApprovedContact | undefined;
        if (where.id) {
          found = memoryStore.approvedContacts.get(where.id);
        } else if (where.childId_targetParentId) {
          const { childId, targetParentId } = where.childId_targetParentId;
          found = Array.from(memoryStore.approvedContacts.values()).find(
            (c) => c.childId === childId && c.targetParentId === targetParentId
          );
        }
        if (!found) return null;
        const res: AnyObj = { ...found };
        if (include?.child) {
          const child = memoryStore.children.get(found.childId);
          res.child = child ? pickFields(child as AnyObj, include.child.select) : null;
        }
        return res;
      },
      async findMany({ where, select }: AnyObj = {}) {
        return Array.from(memoryStore.approvedContacts.values())
          .filter((c) => matchesWhere(c, where))
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
          .map((c) => pickFields(c as AnyObj, select));
      },
      async create({ data }: AnyObj) {
        const record: ApprovedContact = {
          id: data.id ?? newUuid(),
          childId: data.childId,
          targetParentId: data.targetParentId,
          displayName: data.displayName,
          avatarUrl: data.avatarUrl ?? null,
          isActive: data.isActive ?? true,
          createdAt: new Date(),
        };
        memoryStore.approvedContacts.set(record.id, record);
        return { ...record };
      },
      async update({ where, data }: AnyObj) {
        const existing = memoryStore.approvedContacts.get(where.id);
        if (!existing) throw new Error('ApprovedContact not found');
        const updated: ApprovedContact = { ...existing, ...data };
        memoryStore.approvedContacts.set(updated.id, updated);
        return { ...updated };
      },
      async upsert({ where, update, create }: AnyObj) {
        const client = getClient();
        const existing = await client.approvedContact.findUnique({ where });
        return existing
          ? client.approvedContact.update({ where: { id: existing.id }, data: update })
          : client.approvedContact.create({ data: create });
      },
    },
  };
}
