import { prisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';
import {
  AuthUser,
  ChildDeviceJwtPayload,
  ParentJwtPayload,
} from '../../middleware/auth.middleware';

const TARGET_SETUP_SLA_MS = 2000;

export async function listChildCallLogs(childId: string, parentId: string, limit = 25) {
  const child = await prisma.child.findFirst({
    where: { id: childId, parentId },
    select: { id: true, nickname: true },
  });
  if (!child) {
    throw new AppError('Child not found or access denied', 404);
  }

  const safeLimit = Math.min(100, Math.max(1, limit));
  const logs = await prisma.callLog.findMany({
    where: { childId: child.id },
    orderBy: { startedAt: 'desc' },
    take: safeLimit,
  });

  const setupValues = logs
    .map((l) => l.setupDurationMs)
    .filter((v): v is number => typeof v === 'number');
  const underTwoSecCount = setupValues.filter((ms) => ms < TARGET_SETUP_SLA_MS).length;

  return {
    childId: child.id,
    metrics: {
      totalCalls: logs.length,
      completedCount: logs.filter((l) => l.status === 'COMPLETED').length,
      smartWaitTriggeredCount: logs.filter((l) => l.status === 'BUSY').length,
      avgSetupDurationMs:
        setupValues.length > 0
          ? Math.round(setupValues.reduce((a, b) => a + b, 0) / setupValues.length)
          : null,
      underTwoSecRatePct:
        setupValues.length > 0
          ? Number(((underTwoSecCount / setupValues.length) * 100).toFixed(1))
          : null,
      slaTargetMs: TARGET_SETUP_SLA_MS,
    },
    logs,
  };
}

export async function recordCallSetupMetric(
  callId: string,
  setupDurationMs: number,
  user: AuthUser
) {
  const existing = await prisma.callLog.findUnique({ where: { id: callId } });
  if (!existing) {
    throw new AppError('Call log not found', 404);
  }

  const isAuthorizedParticipant =
    (user.role === 'parent' && existing.parentId === (user as ParentJwtPayload).parentId) ||
    (user.role === 'child' && existing.childId === (user as ChildDeviceJwtPayload).childId);

  if (!isAuthorizedParticipant) {
    throw new AppError('Access denied for this call log', 403);
  }

  const updated = await prisma.callLog.update({
    where: { id: callId },
    data: { setupDurationMs },
  });

  return {
    callLog: updated,
    meetsSlaTarget: setupDurationMs < TARGET_SETUP_SLA_MS,
  };
}
