import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { hashTokenSha256 } from '../utils/tokenHash';

export interface ParentJwtPayload {
  role: 'parent';
  parentId: string;
  email: string;
}

export interface ChildDeviceJwtPayload {
  role: 'child';
  childId: string;
  parentId: string;
}

export type AuthUser = ParentJwtPayload | ChildDeviceJwtPayload;

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  return header.slice(7).trim();
}

export async function verifyTokenAndActiveDevice(token: string): Promise<AuthUser | null> {
  try {
    const parentPayload = jwt.verify(token, env.jwtSecret) as ParentJwtPayload;
    if (parentPayload.role === 'parent') {
      return parentPayload;
    }
  } catch {
    // Fall through to child device token verification
  }

  try {
    const childPayload = jwt.verify(token, env.deviceJwtSecret) as ChildDeviceJwtPayload;
    if (childPayload.role === 'child') {
      const child = await prisma.child.findUnique({
        where: { id: childPayload.childId },
        select: { deviceTokenHash: true },
      });
      const incomingHash = hashTokenSha256(token);
      if (child && child.deviceTokenHash && child.deviceTokenHash === incomingHash) {
        return childPayload;
      }
    }
  } catch {
    // Invalid or expired child token
  }

  return null;
}

export function requireParentAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authorization token required' });
    return;
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret) as ParentJwtPayload;
    if (payload.role !== 'parent') {
      res.status(403).json({ error: 'Parent authorization required' });
      return;
    }
    req.user = payload;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export async function requireChildOrParentAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authorization token required' });
    return;
  }

  try {
    const verifiedUser = await verifyTokenAndActiveDevice(token);
    if (!verifiedUser) {
      res.status(401).json({ error: 'Invalid, expired, or revoked token' });
      return;
    }
    req.user = verifiedUser;
    next();
  } catch (err) {
    next(err);
  }
}
