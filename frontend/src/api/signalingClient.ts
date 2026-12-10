import { io, Socket } from 'socket.io-client';
import { API_BASE_URL } from './httpClient';

export function createSignalingSocket(token: string): Socket {
  return io(API_BASE_URL, {
    auth: { token },
    transports: ['websocket', 'polling'],
  });
}
