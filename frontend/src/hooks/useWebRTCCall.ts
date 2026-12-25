import { useCallback, useEffect, useRef, useState } from 'react';
import { Socket } from 'socket.io-client';
import { createSignalingSocket } from '../api/signalingClient';
import { webrtcApi } from '../api/platformApi';

export type CallPhase = 'IDLE' | 'RINGING' | 'INCOMING' | 'CONNECTED' | 'SMART_WAIT';

export interface CoPlayPacket {
  kind: 'DRAW' | 'CLEAR_CANVAS' | 'MEMORY_FLIP' | 'MEMORY_RESET' | 'STORY_PAGE';
  payload?: Record<string, unknown>;
}

export function useWebRTCCall(options: {
  token: string | null;
  myRole: 'parent' | 'child';
  onCoPlayPacket?: (packet: CoPlayPacket) => void;
}) {
  const { token, myRole, onCoPlayPacket } = options;
  const [phase, setPhase] = useState<CallPhase>('IDLE');
  const [activeCallId, setActiveCallId] = useState<string | null>(null);
  const [peerId, setPeerId] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [camHidden, setCamHidden] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const dcRef = useRef<RTCDataChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const callStartedAtRef = useRef<number>(0);
  const onCoPlayRef = useRef(onCoPlayPacket);
  onCoPlayRef.current = onCoPlayPacket;

  const cleanupPeer = useCallback(() => {
    dcRef.current?.close();
    dcRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
  }, []);

  const attachDataChannel = useCallback((channel: RTCDataChannel) => {
    dcRef.current = channel;
    channel.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(ev.data as string) as CoPlayPacket;
        onCoPlayRef.current?.(parsed);
      } catch {
        // Ignore malformed P2P message
      }
    };
  }, []);

  const buildPeerConnection = useCallback(
    async (targetRole: 'parent' | 'child', targetId: string, isInitiator: boolean) => {
      if (!token) return null;
      cleanupPeer();

      const { iceServers } = await webrtcApi
        .getIceServers(token)
        .catch(() => ({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }));

      const pc = new RTCPeerConnection({ iceServers });
      pcRef.current = pc;

      try {
        if (navigator.mediaDevices?.getUserMedia) {
          const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
          localStreamRef.current = stream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = stream;
          }
          stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        }
      } catch {
        // Headless test browsers or devices without camera still establish DataChannel + P2P signaling
      }

      pc.ontrack = (event) => {
        if (remoteVideoRef.current && event.streams[0]) {
          remoteVideoRef.current.srcObject = event.streams[0];
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && socketRef.current) {
          socketRef.current.emit('webrtc:ice-candidate', {
            targetRole,
            targetId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      if (isInitiator) {
        const channel = pc.createDataChannel('coplay');
        attachDataChannel(channel);
      } else {
        pc.ondatachannel = (ev) => attachDataChannel(ev.channel);
      }

      return pc;
    },
    [attachDataChannel, cleanupPeer, token]
  );

  useEffect(() => {
    if (!token) return;
    const socket = createSignalingSocket(token);
    socketRef.current = socket;

    socket.on('call:incoming', (data: { callId: string; childId: string }) => {
      callStartedAtRef.current = performance.now();
      setActiveCallId(data.callId);
      setPeerId(data.childId);
      setPhase('INCOMING');
    });

    socket.on('call:busy', () => {
      cleanupPeer();
      setPhase('SMART_WAIT');
    });

    socket.on('call:accepted', async (data: { callId: string; parentId: string }) => {
      setActiveCallId(data.callId);
      setPeerId(data.parentId);
      setPhase('CONNECTED');
      const pc = await buildPeerConnection('parent', data.parentId, true);
      if (pc) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc:offer', {
          targetRole: 'parent',
          targetId: data.parentId,
          sdp: offer,
          callId: data.callId,
        });
      }
    });

    socket.on(
      'webrtc:offer',
      async (data: { fromRole: 'parent' | 'child'; fromId: string; sdp: RTCSessionDescriptionInit; callId?: string }) => {
        const pc = await buildPeerConnection(data.fromRole, data.fromId, false);
        if (!pc) return;
        await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:answer', {
          targetRole: data.fromRole,
          targetId: data.fromId,
          sdp: answer,
          callId: data.callId,
        });
      }
    );

    socket.on('webrtc:answer', async (data: { sdp: RTCSessionDescriptionInit }) => {
      if (pcRef.current) {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(data.sdp));
      }
    });

    socket.on('webrtc:ice-candidate', async (data: { candidate: RTCIceCandidateInit }) => {
      if (pcRef.current && data.candidate) {
        await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
      }
    });

    socket.on('call:ended', () => {
      cleanupPeer();
      setPhase('IDLE');
      setActiveCallId(null);
    });

    return () => {
      cleanupPeer();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [buildPeerConnection, cleanupPeer, token]);

  const initiateCallToParent = useCallback((targetParentId: string) => {
    if (!socketRef.current) return;
    callStartedAtRef.current = performance.now();
    setPeerId(targetParentId);
    setPhase('RINGING');
    socketRef.current.emit('call:initiate', { targetParentId }, (ack: Record<string, unknown>) => {
      if (ack?.status === 'BUSY') {
        setPhase('SMART_WAIT');
      } else if (typeof ack?.callId === 'string') {
        setActiveCallId(ack.callId);
      }
    });
  }, []);

  const acceptIncomingCall = useCallback(() => {
    if (!socketRef.current || !activeCallId || !peerId) return;
    const setupDurationMs = Math.max(1, Math.round(performance.now() - callStartedAtRef.current));
    socketRef.current.emit('call:accept', {
      callId: activeCallId,
      childId: peerId,
      setupDurationMs,
    });
    setPhase('CONNECTED');
  }, [activeCallId, peerId]);

  const rejectIncomingCall = useCallback(() => {
    if (!socketRef.current || !activeCallId || !peerId) return;
    socketRef.current.emit('call:reject', {
      callId: activeCallId,
      childId: peerId,
      reason: 'BUSY',
    });
    setPhase('IDLE');
    setActiveCallId(null);
  }, [activeCallId, peerId]);

  const endActiveCall = useCallback(() => {
    if (socketRef.current && peerId) {
      const targetRole = myRole === 'child' ? 'parent' : 'child';
      socketRef.current.emit('call:end', {
        callId: activeCallId ?? undefined,
        targetRole,
        targetId: peerId,
      });
    }
    cleanupPeer();
    setPhase('IDLE');
    setActiveCallId(null);
  }, [activeCallId, cleanupPeer, myRole, peerId]);

  const toggleParentBusy = useCallback((nextBusy: boolean) => {
    setIsBusy(nextBusy);
    socketRef.current?.emit('parent:set-busy', { isBusy: nextBusy });
  }, []);

  const sendCoPlayPacket = useCallback((packet: CoPlayPacket) => {
    if (dcRef.current?.readyState === 'open') {
      dcRef.current.send(JSON.stringify(packet));
    }
  }, []);

  const toggleMic = useCallback(() => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  }, [micMuted]);

  const toggleCam = useCallback(() => {
    const next = !camHidden;
    setCamHidden(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  }, [camHidden]);

  return {
    phase,
    setPhase,
    activeCallId,
    peerId,
    isBusy,
    micMuted,
    camHidden,
    localVideoRef,
    remoteVideoRef,
    initiateCallToParent,
    acceptIncomingCall,
    rejectIncomingCall,
    endActiveCall,
    toggleParentBusy,
    sendCoPlayPacket,
    toggleMic,
    toggleCam,
  };
}
