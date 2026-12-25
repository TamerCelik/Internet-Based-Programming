import * as SecureStore from 'expo-secure-store';

// Derlemeden önce .env içine sunucu adresini yazın
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:3000';

export type Session = { kind: 'parent' | 'child' | 'contact'; token: string; contactId?: number };
export type Contact = {
  id: number; name: string; role: string; avatar: string;
  photo: string | null; busy: boolean; is_self: boolean;
};
export type Domain = 'attention' | 'memory' | 'logic' | 'language';
export type State = {
  parentName: string; childName: string; childAge: number;
  dailyLimit: number; bonusMinutes: number; remoteLock: boolean;
  remainingSec: number; streak: number; studyGroup: 'adaptive' | 'fixed';
  contacts: Contact[];
  levels: Record<Domain, number>;
  stats: Partial<Record<Domain, { score: number; ms: number; n: number }>>;
};

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string; timeoutMs?: number } = {}): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 15_000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
      headers: {
        'content-type': 'application/json',
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(json.error ?? 'Bağlantı hatası'), { status: res.status });
    return json as T;
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new Error('Sunucu yanıt vermedi (zaman aşımı)');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export const loadSession = async (): Promise<Session | null> => {
  const raw = await SecureStore.getItemAsync('session');
  return raw ? JSON.parse(raw) : null;
};
export const saveSession = (s: Session | null) =>
  s ? SecureStore.setItemAsync('session', JSON.stringify(s)) : SecureStore.deleteItemAsync('session');

export async function claimCode(code: string): Promise<Session> {
  return api<Session>('/pairing/claim', { body: { code } });
}
