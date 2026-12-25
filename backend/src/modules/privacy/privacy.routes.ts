import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { AppError } from '../../middleware/errorHandler';
import { ParentJwtPayload, requireParentAuth } from '../../middleware/auth.middleware';

export const privacyRouter = Router();

const pinBodySchema = z.object({
  pin: z.string().regex(/^\d{4}$/, 'PIN must be exactly 4 digits'),
});

/**
 * KVKK Madde 11: Şeffaflık & Veri Minimizasyonu Özeti
 * Ebeveyne hangi verilerin tutulduğunu ve ses/görüntü kaydı yapılmadığını raporlar.
 */
privacyRouter.get('/summary', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;

    const parent = await prisma.parent.findUnique({
      where: { id: user.parentId },
      select: {
        id: true,
        email: true,
        kvkkConsentAt: true,
        createdAt: true,
        children: {
          select: {
            id: true,
            nickname: true,
            ageGroup: true,
            deviceTokenHash: true,
            _count: {
              select: {
                gameSessions: true,
                callLogs: true,
                approvedContacts: true,
              },
            },
          },
        },
      },
    });

    if (!parent) {
      throw new AppError('Parent not found', 404);
    }

    res.json({
      kvkkCompliance: {
        lawReference: '6698 Sayılı KVKK Veri Minimizasyonu İlkesi',
        mediaRecordingEnabled: false,
        thirdPartyAdOrTrackerSdks: false,
        consentRecordedAt: parent.kvkkConsentAt,
      },
      storedDataSummary: {
        parentEmail: parent.email,
        childrenCount: parent.children.length,
        children: parent.children.map((c) => ({
          id: c.id,
          nickname: c.nickname,
          ageGroup: c.ageGroup,
          isDevicePaired: Boolean(c.deviceTokenHash),
          gameSessionCount: c._count.gameSessions,
          callMetadataCount: c._count.callLogs,
          approvedContactsCount: c._count.approvedContacts,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * KVKK Madde 7: Unutulma / Veri Silme Hakkı
 * Ebeveyn 4 haneli PIN doğrulaması ile çocuğa ait tüm oyun ve arama metadata geçmişini kalıcı olarak siler.
 */
privacyRouter.delete('/children/:childId/history', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;
    const { pin } = pinBodySchema.parse(req.body);

    const parent = await prisma.parent.findUnique({
      where: { id: user.parentId },
      select: { pinHash: true },
    });
    if (!parent) {
      throw new AppError('Parent not found', 404);
    }

    const pinValid = await bcrypt.compare(pin, parent.pinHash);
    if (!pinValid) {
      throw new AppError('Invalid parent PIN', 403);
    }

    const child = await prisma.child.findFirst({
      where: { id: req.params.childId, parentId: user.parentId },
      select: { id: true },
    });
    if (!child) {
      throw new AppError('Child not found or access denied', 404);
    }

    const [deletedGames, deletedCalls] = await prisma.$transaction([
      prisma.gameSession.deleteMany({ where: { childId: child.id } }),
      prisma.callLog.deleteMany({ where: { childId: child.id } }),
      prisma.child.update({
        where: { id: child.id },
        data: { currentDifficultyLevel: 1, consecutiveCorrect: 0 },
      }),
    ]);

    res.json({
      cleared: true,
      deletedGameSessions: deletedGames.count,
      deletedCallLogs: deletedCalls.count,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Kayıp/Değiştirilen Tablet Güvenliği: Çocuk cihazının eşleşmesini anında iptal eder.
 */
privacyRouter.post('/children/:childId/revoke-device', requireParentAuth, async (req, res, next) => {
  try {
    const user = req.user as ParentJwtPayload;

    const child = await prisma.child.findFirst({
      where: { id: req.params.childId, parentId: user.parentId },
      select: { id: true },
    });
    if (!child) {
      throw new AppError('Child not found or access denied', 404);
    }

    await prisma.$transaction([
      prisma.child.update({
        where: { id: child.id },
        data: { deviceTokenHash: null },
      }),
      prisma.pairingCode.updateMany({
        where: { childId: child.id, usedAt: null },
        data: { usedAt: new Date() },
      }),
    ]);

    res.json({
      revoked: true,
      childId: child.id,
      message: 'Device pairing revoked. A new pairing code is required to reconnect.',
    });
  } catch (err) {
    next(err);
  }
});
