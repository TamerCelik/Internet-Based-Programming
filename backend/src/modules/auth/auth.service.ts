import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';
import { ParentJwtPayload } from '../../middleware/auth.middleware';

export interface RegisterParentInput {
  email: string;
  password: string;
  pin: string;
  displayName: string;
  kvkkConsent: true;
}

export interface LoginParentInput {
  email: string;
  password: string;
}

export class AuthService {
  constructor(private readonly db: PrismaClient = prisma) {}

  private signParentToken(payload: ParentJwtPayload): string {
    return jwt.sign(payload, env.jwtSecret, {
      expiresIn: env.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    });
  }

  async register(input: RegisterParentInput) {
    const normalizedEmail = input.email.toLowerCase();
    const existing = await this.db.parent.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      throw new AppError('Email already registered', 409);
    }

    const [passwordHash, pinHash] = await Promise.all([
      bcrypt.hash(input.password, 10),
      bcrypt.hash(input.pin, 10),
    ]);

    const parent = await this.db.parent.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        pinHash,
        displayName: input.displayName,
        kvkkConsentAt: new Date(),
      },
      select: {
        id: true,
        email: true,
        displayName: true,
        kvkkConsentAt: true,
        createdAt: true,
      },
    });

    const token = this.signParentToken({
      role: 'parent',
      parentId: parent.id,
      email: parent.email,
    });

    return { parent, token };
  }

  async login(input: LoginParentInput) {
    const parent = await this.db.parent.findUnique({
      where: { email: input.email.toLowerCase() },
    });
    if (!parent) {
      throw new AppError('Invalid email or password', 401);
    }

    const valid = await bcrypt.compare(input.password, parent.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password', 401);
    }

    const token = this.signParentToken({
      role: 'parent',
      parentId: parent.id,
      email: parent.email,
    });

    return {
      parent: {
        id: parent.id,
        email: parent.email,
        displayName: parent.displayName,
        kvkkConsentAt: parent.kvkkConsentAt,
      },
      token,
    };
  }

  async verifyPin(parentId: string, pin: string): Promise<{ verified: true }> {
    const parent = await this.db.parent.findUnique({
      where: { id: parentId },
      select: { pinHash: true },
    });
    if (!parent) {
      throw new AppError('Parent not found', 404);
    }

    const valid = await bcrypt.compare(pin, parent.pinHash);
    if (!valid) {
      throw new AppError('Invalid PIN', 403);
    }

    return { verified: true };
  }

  async getProfile(parentId: string) {
    const parent = await this.db.parent.findUnique({
      where: { id: parentId },
      select: {
        id: true,
        email: true,
        displayName: true,
        kvkkConsentAt: true,
        createdAt: true,
      },
    });
    if (!parent) {
      throw new AppError('Parent not found', 404);
    }
    return parent;
  }
}

export const authService = new AuthService();
