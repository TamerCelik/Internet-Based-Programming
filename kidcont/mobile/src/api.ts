import * as SecureStore from 'expo-secure-store';

// Üretim derlemelerinde yalnızca HTTPS/TLS sunucu adresi zorunludur; HTTP fallback sadece geliştirme modunda aktiftir.
const rawApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
const isDev = typeof __DEV__ !== 'undefined' ? __DEV__ : process.env.NODE_ENV !== 'production';
if (!isDev && (!rawApiUrl || !rawApiUrl.startsWith('https://'))) {
  throw new Error('Production builds require an HTTPS EXPO_PUBLIC_API_URL');
}
export const API_URL = rawApiUrl || 'http://10.0.2.2:3000';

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
