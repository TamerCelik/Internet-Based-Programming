import { Socket } from 'socket.io';
import { AuthUser, verifyTokenAndActiveDevice } from '../middleware/auth.middleware';

export interface AuthenticatedSocket extends Socket {
  data: {
    user: AuthUser;
    isBusy?: boolean;
  };
}

export function getUserRoom(role: 'parent' | 'child', id: string): string {
  return `${role}:${id}`;
}

export async function authenticateSocketMiddleware(
  socket: Socket,
  next: (err?: Error) => void
): Promise<void> {
  const token =
    (socket.handshake.auth?.token as string | undefined) ??
    (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, '') as string | undefined);

  if (!token) {
    next(new Error('Authentication token required'));
    return;
  }

  try {
    const verifiedUser = await verifyTokenAndActiveDevice(token);
    if (!verifiedUser) {
      next(new Error('Invalid, expired, or revoked token'));
      return;
    }
    socket.data.user = verifiedUser;
    socket.data.isBusy = false;
    next();
  } catch {
    next(new Error('Unauthorized'));
  }
}
