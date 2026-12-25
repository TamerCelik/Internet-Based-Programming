import { CallStatus, PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AuthUser } from '../middleware/auth.middleware';

export const initiateCallSchema = z.object({
  targetParentId: z.string().uuid(),
});

export const acceptCallSchema = z.object({
  callId: z.string().uuid(),
  childId: z.string().uuid(),
  setupDurationMs: z.number().int().min(0).max(60000).optional(),
});

export const rejectCallSchema = z.object({
  callId: z.string().uuid(),
  childId: z.string().uuid(),
  reason: z.enum(['BUSY', 'REJECTED']).optional(),
});

export const endCallSchema = z.object({
  callId: z.string().uuid().optional(),
  targetRole: z.enum(['parent', 'child']),
  targetId: z.string().uuid(),
});

export const sdpRelaySchema = z.object({
  targetRole: z.enum(['parent', 'child']),
  targetId: z.string().uuid(),
  sdp: z.unknown(),
  callId: z.string().uuid().optional(),
});

export const iceRelaySchema = z.object({
  targetRole: z.enum(['parent', 'child']),
  targetId: z.string().uuid(),
  candidate: z.unknown(),
});

export class SignalingService {
  constructor(private readonly db: PrismaClient = prisma) {}

  async isApprovedPair(childId: string, parentId: string): Promise<boolean> {
    const approved = await this.db.approvedContact.findFirst({
      where: {
        childId,
        targetParentId: parentId,
        isActive: true,
      },
    });
    return Boolean(approved);
  }

  async canExchangeSignaling(
    sender: AuthUser,
    targetRole: 'parent' | 'child',
    targetId: string
  ): Promise<boolean> {
    if (sender.role === targetRole) {
      return false;
    }
    const childId = sender.role === 'child' ? sender.childId : targetId;
    const parentId = sender.role === 'parent' ? sender.parentId : targetId;
    return this.isApprovedPair(childId, parentId);
  }

  async createBusyCallLog(childId: string, parentId: string) {
    return this.db.callLog.create({
      data: {
        childId,
        parentId,
        status: CallStatus.BUSY,
        endedAt: new Date(),
      },
    });
  }

  async createInitiatedCallLog(childId: string, parentId: string) {
    return this.db.callLog.create({
      data: {
        childId,
        parentId,
        status: CallStatus.INITIATED,
      },
    });
  }

  async acceptCall(parentId: string, callId: string, childId: string, setupDurationMs?: number) {
    const log = await this.db.callLog.findUnique({ where: { id: callId } });
    if (!log || log.parentId !== parentId || log.childId !== childId) {
      return null;
    }
    const computedSetupMs =
      setupDurationMs ?? Math.max(1, Date.now() - log.startedAt.getTime());
    return this.db.callLog.update({
      where: { id: callId },
      data: { setupDurationMs: computedSetupMs },
    });
  }

  async rejectCall(
    parentId: string,
    callId: string,
    childId: string,
    reason?: 'BUSY' | 'REJECTED'
  ) {
    const log = await this.db.callLog.findUnique({ where: { id: callId } });
    if (!log || log.parentId !== parentId || log.childId !== childId) {
      return null;
    }
    const status = reason === 'BUSY' ? CallStatus.BUSY : CallStatus.REJECTED;
    return this.db.callLog.update({
      where: { id: callId },
      data: { status, endedAt: new Date() },
    });
  }

  async endCall(
    sender: AuthUser,
    targetRole: 'parent' | 'child',
    targetId: string,
    callId?: string
  ): Promise<boolean> {
    const allowed = await this.canExchangeSignaling(sender, targetRole, targetId);
    if (!allowed) {
      return false;
    }
    if (callId) {
      const log = await this.db.callLog.findUnique({ where: { id: callId } });
      const childId = sender.role === 'child' ? sender.childId : targetId;
      const parentId = sender.role === 'parent' ? sender.parentId : targetId;
      if (!log || log.childId !== childId || log.parentId !== parentId) {
        return false;
      }
      await this.db.callLog.update({
        where: { id: callId },
        data: { status: CallStatus.COMPLETED, endedAt: new Date() },
      });
    }
    return true;
  }

  async markPendingCallsMissedOnDisconnect(user: AuthUser): Promise<void> {
    const where =
      user.role === 'parent'
        ? { parentId: user.parentId, status: CallStatus.INITIATED }
        : { childId: user.childId, status: CallStatus.INITIATED };
    await this.db.callLog.updateMany({
      where,
      data: { status: CallStatus.MISSED, endedAt: new Date() },
    });
  }
}

export const signalingService = new SignalingService();
