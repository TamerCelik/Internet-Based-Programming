import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { env } from '../config/env';
import {
  AuthenticatedSocket,
  authenticateSocketMiddleware,
  getUserRoom,
} from './signaling.auth';
import {
  acceptCallSchema,
  endCallSchema,
  iceRelaySchema,
  initiateCallSchema,
  rejectCallSchema,
  sdpRelaySchema,
  signalingService,
} from './signaling.service';

type AckCallback = (resp: Record<string, unknown>) => void;

export function attachSignalingServer(httpServer: HttpServer): Server {
  const io = new Server(httpServer, {
    cors: {
      origin: env.corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true,
    },
  });

  io.use(authenticateSocketMiddleware);

  const busyParents = new Set<string>();

  io.on('connection', (rawSocket: Socket) => {
    const socket = rawSocket as AuthenticatedSocket;
    const user = socket.data.user;
    const myId = user.role === 'parent' ? user.parentId : user.childId;
    const myRoom = getUserRoom(user.role, myId);

    socket.join(myRoom);

    socket.on('parent:set-busy', (payload: { isBusy?: boolean }, ack?: AckCallback) => {
      if (user.role !== 'parent') {
        ack?.({ error: 'Only parent accounts can toggle busy status' });
        return;
      }
      const nextBusy = Boolean(payload?.isBusy);
      if (nextBusy) {
        busyParents.add(user.parentId);
      } else {
        busyParents.delete(user.parentId);
      }
      socket.data.isBusy = nextBusy;
      ack?.({ isBusy: nextBusy });
    });

    socket.on('call:initiate', async (rawPayload: unknown, ack?: AckCallback) => {
      if (user.role !== 'child') {
        ack?.({ error: 'Only child devices can initiate one-tap calls' });
        return;
      }
      const parsed = initiateCallSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid targetParentId' });
        return;
      }

      try {
        const { targetParentId } = parsed.data;
        const approved = await signalingService.isApprovedPair(user.childId, targetParentId);
        if (!approved) {
          ack?.({ error: 'Target contact is not approved' });
          return;
        }

        const targetRoom = getUserRoom('parent', targetParentId);
        const targetSockets = await io.in(targetRoom).fetchSockets();

        if (targetSockets.length === 0 || busyParents.has(targetParentId)) {
          const log = await signalingService.createBusyCallLog(user.childId, targetParentId);
          socket.emit('call:busy', {
            callId: log.id,
            parentId: targetParentId,
            smartWaitMode: true,
            message: 'Ebeveyn şu an meşgul, Akıllı Bekleme Modu başlatılıyor.',
          });
          ack?.({ status: 'BUSY', callId: log.id, smartWaitMode: true });
          return;
        }

        const callLog = await signalingService.createInitiatedCallLog(user.childId, targetParentId);
        io.to(targetRoom).emit('call:incoming', {
          callId: callLog.id,
          childId: user.childId,
          startedAt: callLog.startedAt,
        });
        ack?.({ status: 'RINGING', callId: callLog.id });
      } catch (err) {
        console.error('[Signaling] call:initiate error:', err);
        ack?.({ error: 'Failed to initiate call' });
      }
    });

    socket.on('call:accept', async (rawPayload: unknown, ack?: AckCallback) => {
      if (user.role !== 'parent') {
        ack?.({ error: 'Only parent accounts can accept calls' });
        return;
      }
      const parsed = acceptCallSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid accept payload' });
        return;
      }
      const updated = await signalingService.acceptCall(
        user.parentId,
        parsed.data.callId,
        parsed.data.childId,
        parsed.data.setupDurationMs
      );
      if (!updated) {
        ack?.({ error: 'Call not found or unauthorized' });
        return;
      }
      io.to(getUserRoom('child', parsed.data.childId)).emit('call:accepted', {
        callId: parsed.data.callId,
        parentId: user.parentId,
      });
      ack?.({ status: 'ACCEPTED', callId: updated.id });
    });

    socket.on('call:reject', async (rawPayload: unknown, ack?: AckCallback) => {
      if (user.role !== 'parent') {
        ack?.({ error: 'Only parent accounts can reject calls' });
        return;
      }
      const parsed = rejectCallSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid reject payload' });
        return;
      }
      const updated = await signalingService.rejectCall(
        user.parentId,
        parsed.data.callId,
        parsed.data.childId,
        parsed.data.reason
      );
      if (!updated) {
        ack?.({ error: 'Call not found or unauthorized' });
        return;
      }
      io.to(getUserRoom('child', parsed.data.childId)).emit('call:busy', {
        callId: parsed.data.callId,
        parentId: user.parentId,
        smartWaitMode: true,
      });
      ack?.({ status: updated.status, callId: updated.id });
    });

    socket.on('call:end', async (rawPayload: unknown, ack?: AckCallback) => {
      const parsed = endCallSchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid call:end payload' });
        return;
      }
      const ok = await signalingService.endCall(
        user,
        parsed.data.targetRole,
        parsed.data.targetId,
        parsed.data.callId
      );
      if (!ok) {
        ack?.({ error: 'Unauthorized call termination attempt' });
        return;
      }
      io.to(getUserRoom(parsed.data.targetRole, parsed.data.targetId)).emit('call:ended', {
        callId: parsed.data.callId,
      });
      ack?.({ status: 'ENDED' });
    });

    socket.on('webrtc:offer', async (rawPayload: unknown, ack?: AckCallback) => {
      const parsed = sdpRelaySchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid offer payload' });
        return;
      }
      const allowed = await signalingService.canExchangeSignaling(
        user,
        parsed.data.targetRole,
        parsed.data.targetId
      );
      if (!allowed) {
        ack?.({ error: 'Forbidden signaling target' });
        return;
      }
      io.to(getUserRoom(parsed.data.targetRole, parsed.data.targetId)).emit('webrtc:offer', {
        fromRole: user.role,
        fromId: myId,
        sdp: parsed.data.sdp,
        callId: parsed.data.callId,
      });
      ack?.({ delivered: true });
    });

    socket.on('webrtc:answer', async (rawPayload: unknown, ack?: AckCallback) => {
      const parsed = sdpRelaySchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid answer payload' });
        return;
      }
      const allowed = await signalingService.canExchangeSignaling(
        user,
        parsed.data.targetRole,
        parsed.data.targetId
      );
      if (!allowed) {
        ack?.({ error: 'Forbidden signaling target' });
        return;
      }
      io.to(getUserRoom(parsed.data.targetRole, parsed.data.targetId)).emit('webrtc:answer', {
        fromRole: user.role,
        fromId: myId,
        sdp: parsed.data.sdp,
        callId: parsed.data.callId,
      });
      ack?.({ delivered: true });
    });

    socket.on('webrtc:ice-candidate', async (rawPayload: unknown, ack?: AckCallback) => {
      const parsed = iceRelaySchema.safeParse(rawPayload);
      if (!parsed.success) {
        ack?.({ error: 'Invalid ICE candidate payload' });
        return;
      }
      const allowed = await signalingService.canExchangeSignaling(
        user,
        parsed.data.targetRole,
        parsed.data.targetId
      );
      if (!allowed) {
        ack?.({ error: 'Forbidden signaling target' });
        return;
      }
      io.to(getUserRoom(parsed.data.targetRole, parsed.data.targetId)).emit(
        'webrtc:ice-candidate',
        {
          fromRole: user.role,
          fromId: myId,
          candidate: parsed.data.candidate,
        }
      );
      ack?.({ delivered: true });
    });

    socket.on('disconnect', async () => {
      const remaining = await io.in(myRoom).fetchSockets();
      if (remaining.length === 0) {
        if (user.role === 'parent') {
          busyParents.delete(user.parentId);
        }
        await signalingService.markPendingCallsMissedOnDisconnect(user);
      }
    });
  });

  return io;
}
