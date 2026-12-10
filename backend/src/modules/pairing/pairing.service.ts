import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';
import { ChildDeviceJwtPayload } from '../../middleware/auth.middleware';
import { hashTokenSha256 } from '../../utils/tokenHash';

export interface CreateChildInput {
  nickname: string;
  ageGroup: '3-5' | '6-8' | '9-11';
  dailyLimitMinutes?: number;
}

export class PairingService {
  constructor(private readonly db: PrismaClient = prisma) {}

  private async generateUniqueSixDigitCode(): Promise<string> {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = crypto.randomInt(100000, 1000000).toString();
      const collision = await this.db.pairingCode.findUnique({ where: { code: candidate } });
      if (!collision) {
        return candidate;
      }
    }
    throw new AppError('Could not allocate unique pairing code, retry', 503);
  }

  async createChildProfile(parentId: string, input: CreateChildInput) {
    const parent = await this.db.parent.findUnique({
      where: { id: parentId },
      select: { id: true, displayName: true },
    });
    if (!parent) {
      throw new AppError('Parent not found', 404);
    }

    return this.db.child.create({
      data: {
        parentId: parent.id,
        nickname: input.nickname,
        ageGroup: input.ageGroup,
        screenTimeRule: {
          create: { dailyLimitMinutes: input.dailyLimitMinutes ?? 45 },
        },
        approvedContacts: {
          create: {
            targetParentId: parent.id,
            displayName: parent.displayName,
            isActive: true,
          },
        },
      },
      include: {
        screenTimeRule: true,
        approvedContacts: true,
      },
    });
  }

  async listChildren(parentId: string) {
    return this.db.child.findMany({
      where: { parentId },
      include: {
        screenTimeRule: true,
        approvedContacts: { where: { isActive: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async generatePairingCode(parentId: string, childId: string) {
    const child = await this.db.child.findFirst({
      where: { id: childId, parentId },
    });
    if (!child) {
      throw new AppError('Child profile not found', 404);
    }

    // Aynı çocuk için önceki kullanılmamış aktif eşleştirme kodlarını iptal et
    await this.db.pairingCode.updateMany({
      where: { childId: child.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const code = await this.generateUniqueSixDigitCode();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    const pairing = await this.db.pairingCode.create({
      data: {
        parentId,
        childId: child.id,
        code,
        expiresAt,
      },
    });

    return {
      code: pairing.code,
      expiresAt: pairing.expiresAt,
      qrPayload: JSON.stringify({ code: pairing.code, childId: child.id }),
    };
  }

  async claimPairingCode(code: string) {
    const pairing = await this.db.pairingCode.findUnique({
      where: { code },
      include: {
        child: {
          include: {
            approvedContacts: { where: { isActive: true } },
            screenTimeRule: true,
          },
        },
      },
    });

    if (!pairing || pairing.usedAt !== null) {
      throw new AppError('Invalid or already used pairing code', 400);
    }

    if (pairing.expiresAt < new Date()) {
      throw new AppError('Pairing code has expired', 410);
    }

    const devicePayload: ChildDeviceJwtPayload & { nonce: string } = {
      role: 'child',
      childId: pairing.childId,
      parentId: pairing.parentId,
      nonce: crypto.randomUUID(),
    };

    const deviceToken = jwt.sign(devicePayload, env.deviceJwtSecret, {
      expiresIn: '90d',
    });

    const deviceTokenHash = hashTokenSha256(deviceToken);

    await this.db.$transaction([
      this.db.pairingCode.update({
        where: { id: pairing.id },
        data: { usedAt: new Date() },
      }),
      this.db.child.update({
        where: { id: pairing.childId },
        data: { deviceTokenHash },
      }),
    ]);

    return {
      deviceToken,
      child: {
        id: pairing.child.id,
        nickname: pairing.child.nickname,
        ageGroup: pairing.child.ageGroup,
        currentDifficultyLevel: pairing.child.currentDifficultyLevel,
        approvedContacts: pairing.child.approvedContacts,
        screenTimeRule: pairing.child.screenTimeRule,
      },
    };
  }
}

export const pairingService = new PairingService();
