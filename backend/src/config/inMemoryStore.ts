import crypto from 'crypto';
import {
  ApprovedContact,
  CallLog,
  CallStatus,
  Child,
  GameCategory,
  GameSession,
  PairingCode,
  Parent,
  ScreenTimeRule,
} from '@prisma/client';

export interface InMemoryCollections {
  parents: Map<string, Parent>;
  children: Map<string, Child>;
  pairingCodes: Map<string, PairingCode>;
  approvedContacts: Map<string, ApprovedContact>;
  gameSessions: Map<string, GameSession>;
  screenTimeRules: Map<string, ScreenTimeRule>;
  callLogs: Map<string, CallLog>;
}

export const memoryStore: InMemoryCollections = {
  parents: new Map(),
  children: new Map(),
  pairingCodes: new Map(),
  approvedContacts: new Map(),
  gameSessions: new Map(),
  screenTimeRules: new Map(),
  callLogs: new Map(),
};

export function resetInMemoryStore(): void {
  memoryStore.parents.clear();
  memoryStore.children.clear();
  memoryStore.pairingCodes.clear();
  memoryStore.approvedContacts.clear();
  memoryStore.gameSessions.clear();
  memoryStore.screenTimeRules.clear();
  memoryStore.callLogs.clear();
}

export function newUuid(): string {
  return crypto.randomUUID();
}

export function pickFields<T extends Record<string, unknown>>(
  record: T,
  select?: Record<string, boolean>
): Record<string, unknown> {
  if (!select) {
    return { ...record };
  }
  const picked: Record<string, unknown> = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled && key in record) {
      picked[key] = record[key];
    }
  }
  return picked;
}

export function applyIncrement(current: number, input: unknown): number {
  if (typeof input === 'number') {
    return input;
  }
  if (
    input &&
    typeof input === 'object' &&
    'increment' in input &&
    typeof (input as { increment: unknown }).increment === 'number'
  ) {
    return current + (input as { increment: number }).increment;
  }
  return current;
}

export type { GameCategory, CallStatus };
