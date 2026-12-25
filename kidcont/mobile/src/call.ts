import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import { mediaDevices, MediaStream, RTCIceCandidate, RTCPeerConnection, RTCSessionDescription } from 'react-native-webrtc';
import { api, API_URL, type Session } from './api';

export type CallStatus = 'idle' | 'calling' | 'incoming' | 'connected' | 'busy';
export type BoardMessage =
  | { t: 'stroke'; id: string; color: string; points: number[][] }
  | { t: 'clear' }
  | { t: 'story'; page: number }
  | { t: 'deck'; cards: string[]; open: number[]; done: number[] }
  | { t: 'flip'; index: number };

// Sinyalizasyon (WebSocket) + P2P görüntü/ses + veri kanalı
export function useCall(session: Session, onRefresh: () => void) {
  const [status, setStatus] = useState<CallStatus>('idle');
  const [peer, setPeer] = useState<number | null>(null);
  const [local, setLocal] = useState<MediaStream | null>(null);
  const [remote, setRemote] = useState<MediaStream | null>(null);
  const [setupMs, setSetupMs] = useState<number | null>(null);
  const ws = useRef<WebSocket | null>(null);
  const pc = useRef<any>(null);
  const channel = useRef<any>(null);
  const stream = useRef<MediaStream | null>(null);
  const peerRef = useRef<number | null>(null);
  const ice = useRef<any[]>([]);
  const acceptedAt = useRef(0);
  const listener = useRef<(m: BoardMessage) => void>(() => {});
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;

  const signal = (type: string, data?: unknown) => {
    if (ws.current?.readyState !== 1) return false;
    ws.current.send(JSON.stringify({ type, to: peerRef.current, data }));
    return true;
  };

  const cleanup = useCallback((next: CallStatus = 'idle') => {
    channel.current?.close();
    pc.current?.close();
    stream.current?.getTracks().forEach((t) => t.stop());
    channel.current = pc.current = stream.current = null;
    ice.current = [];
    setLocal(null);
    setRemote(null);
    setStatus(next);
  }, []);

  const bindChannel = (ch: any) => {
    channel.current = ch;
    ch.addEventListener('message', (e: any) => listener.current(JSON.parse(e.data)));
  };

  const statusRef = useRef<CallStatus>('idle');
  statusRef.current = status;

  async function createPeer() {
    if (Platform.OS === 'android') {
      const perms = await PermissionsAndroid.requestMultiple([
        'android.permission.CAMERA',
        'android.permission.RECORD_AUDIO',
      ]);
      if (
        perms['android.permission.CAMERA'] !== PermissionsAndroid.RESULTS.GRANTED ||
        perms['android.permission.RECORD_AUDIO'] !== PermissionsAndroid.RESULTS.GRANTED
      ) {
        throw new Error('Görüntülü arama için kamera ve mikrofon izni gerekli.');
      }
    }
    const { iceServers } = await api('/ice', { token: session.token });
    const media = await mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user' } });
    stream.current = media;
    setLocal(media);
    const conn: any = new RTCPeerConnection({ iceServers });
    media.getTracks().forEach((t) => conn.addTrack(t, media));
    conn.addEventListener('icecandidate', (e: any) => e.candidate && signal('ice', e.candidate));
    conn.addEventListener('track', (e: any) => {
      if (e.streams?.[0]) setRemote(e.streams[0]);
    });
    conn.addEventListener('datachannel', (e: any) => bindChannel(e.channel));
    conn.addEventListener('connectionstatechange', () => {
      if (conn.connectionState === 'connected') {
        setStatus('connected');
        setSetupMs(Date.now() - acceptedAt.current);
      }
      if (conn.connectionState === 'failed') {
        signal('end');
        cleanup();
      }
    });
    pc.current = conn;
    return conn;
  }

  async function setRemoteDescription(desc: any) {
    await pc.current.setRemoteDescription(new RTCSessionDescription(desc));
    for (const c of ice.current.splice(0)) await pc.current.addIceCandidate(new RTCIceCandidate(c));
  }

  const handle = useRef<(m: any) => Promise<void>>(async () => {});
  const offerReady = useRef<Promise<any> | null>(null);
  handle.current = async (m) => {
    if (m.type === 'refresh') return refresh.current();
    if (m.type === 'ready') return;
    if (m.type === 'call') {
      if (pc.current || statusRef.current === 'incoming') return; // zaten görüşmede veya çalıyor
      peerRef.current = m.from;
      setPeer(m.from);
      return setStatus('incoming');
    }
    if (m.from !== peerRef.current) return;
    if (m.type === 'busy') return cleanup('busy');
    if (m.type === 'reject') return cleanup('busy');
    if (m.type === 'end') return cleanup();
    if (m.type === 'accept') {
      acceptedAt.current = Date.now();
      const conn = await createPeer();
      bindChannel(conn.createDataChannel('board'));
      const offer = await conn.createOffer({});
      await conn.setLocalDescription(offer);
      signal('offer', offer);
    }
    if (m.type === 'offer') {
      await offerReady.current;
      await setRemoteDescription(m.data);
      const answer = await pc.current.createAnswer();
      await pc.current.setLocalDescription(answer);
      signal('answer', answer);
    }
    if (m.type === 'answer') await setRemoteDescription(m.data);
    if (m.type === 'ice') {
      if (pc.current?.remoteDescription) await pc.current.addIceCandidate(new RTCIceCandidate(m.data));
      else ice.current.push(m.data);
    }
  };

  useEffect(() => {
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    const connect = () => {
      const socket = new WebSocket(`${API_URL.replace(/^http/, 'ws')}/ws`);
      ws.current = socket;
      socket.onopen = () => socket.send(JSON.stringify({ token: session.token }));
      socket.onmessage = (e) =>
        handle.current(JSON.parse(e.data as string)).catch((err) => {
          console.warn('Arama hatası', err);
          signal('end');
          cleanup();
        });
      socket.onclose = () => {
        if (statusRef.current === 'calling' || statusRef.current === 'incoming') cleanup();
        if (!closed) timer = setTimeout(connect, 3000);
      };
    };
    connect();
    return () => {
      closed = true;
      clearTimeout(timer);
      ws.current?.close();
      cleanup();
    };
  }, [session.token]);

  return {
    status, peer, local, remote, setupMs,
    start(contactId: number) {
      peerRef.current = contactId;
      setPeer(contactId);
      setSetupMs(null);
      setStatus('calling');
      if (!signal('call')) setStatus('busy');
    },
    async accept() {
      acceptedAt.current = Date.now();
      setStatus('calling');
      try {
        offerReady.current = createPeer();
        signal('accept');
        await offerReady.current;
      } catch (err) {
        signal('end');
        cleanup();
        throw err;
      }
    },
    reject() {
      signal('reject');
      cleanup();
    },
    end() {
      signal('end');
      cleanup();
    },
    send(m: BoardMessage) {
      if (channel.current?.readyState === 'open') channel.current.send(JSON.stringify(m));
    },
    onBoard(fn: (m: BoardMessage) => void) {
      listener.current = fn;
    },
  };
}
export type Call = ReturnType<typeof useCall>;
