import { apiRequest } from './httpClient';
import {
  AdaptiveSubmitResponse,
  AdaptiveTask,
  AnalyticsResponse,
  ApprovedContact,
  ChildProfile,
  GameCategory,
  ParentProfile,
  ScreenTimeStatus,
} from './types';

export const authApi = {
  register: (data: {
    email: string;
    password: string;
    pin: string;
    displayName: string;
    kvkkConsent: true;
  }) => apiRequest<{ parent: ParentProfile; token: string }>('/api/auth/register', { method: 'POST', body: data }),

  login: (data: { email: string; password: string }) =>
    apiRequest<{ parent: ParentProfile; token: string }>('/api/auth/login', { method: 'POST', body: data }),

  verifyPin: (token: string, pin: string) =>
    apiRequest<{ verified: boolean }>('/api/auth/verify-pin', {
      method: 'POST',
      token,
      body: { pin },
    }),

  me: (token: string) => apiRequest<{ parent: ParentProfile }>('/api/auth/me', { token }),
};

export const pairingApi = {
  createChild: (
    token: string,
    data: { nickname: string; ageGroup: '3-5' | '6-8' | '9-11'; dailyLimitMinutes: number }
  ) => apiRequest<{ child: ChildProfile }>('/api/pairing/children', { method: 'POST', token, body: data }),

  listChildren: (token: string) =>
    apiRequest<{ children: ChildProfile[] }>('/api/pairing/children', { token }),

  generateCode: (token: string, childId: string) =>
    apiRequest<{ code: string; expiresAt: string; qrPayload: string }>('/api/pairing/generate', {
      method: 'POST',
      token,
      body: { childId },
    }),

  claimCode: (code: string) =>
    apiRequest<{ deviceToken: string; child: ChildProfile }>('/api/pairing/claim', {
      method: 'POST',
      body: { code },
    }),
};

export const contactsApi = {
  listForChild: (deviceToken: string) =>
    apiRequest<{ contacts: ApprovedContact[] }>('/api/contacts', { token: deviceToken }),

  listForParent: (parentToken: string, childId: string) =>
    apiRequest<{ contacts: ApprovedContact[] }>(`/api/contacts?childId=${childId}`, {
      token: parentToken,
    }),

  addContact: (
    parentToken: string,
    data: { childId: string; targetParentEmail: string; displayName: string }
  ) =>
    apiRequest<{ contact: ApprovedContact }>('/api/contacts', {
      method: 'POST',
      token: parentToken,
      body: data,
    }),

  removeContact: (parentToken: string, contactId: string) =>
    apiRequest<{ deleted: boolean }>(`/api/contacts/${contactId}`, {
      method: 'DELETE',
      token: parentToken,
    }),
};

export const adaptiveApi = {
  nextTask: (token: string, category: GameCategory) =>
    apiRequest<{ task: AdaptiveTask }>(`/api/adaptive/next-task?category=${category}`, { token }),

  submitResult: (
    token: string,
    data: { category: GameCategory; isCorrect: boolean; reactionTimeMs: number }
  ) =>
    apiRequest<AdaptiveSubmitResponse>('/api/adaptive/submit', {
      method: 'POST',
      token,
      body: data,
    }),
};

export const screenTimeApi = {
  getStatus: (token: string, childId: string) =>
    apiRequest<ScreenTimeStatus>(`/api/screentime/${childId}`, { token }),

  updateLimit: (parentToken: string, childId: string, dailyLimitMinutes: number) =>
    apiRequest(`/api/screentime/${childId}/limit`, {
      method: 'PATCH',
      token: parentToken,
      body: { dailyLimitMinutes },
    }),

  recordUsage: (token: string, childId: string, minutesUsed: number) =>
    apiRequest<ScreenTimeStatus>(`/api/screentime/${childId}/usage`, {
      method: 'POST',
      token,
      body: { minutesUsed },
    }),

  claimBonus: (token: string, childId: string, bonusMinutes = 5) =>
    apiRequest<{ grantedMinutes: number; remainingMinutes: number }>(
      `/api/screentime/${childId}/bonus`,
      { method: 'POST', token, body: { bonusMinutes } }
    ),
};

export const analyticsApi = {
  getChildAnalytics: (parentToken: string, childId: string) =>
    apiRequest<AnalyticsResponse>(`/api/analytics/${childId}`, { token: parentToken }),
};

export const webrtcApi = {
  getIceServers: (token: string) =>
    apiRequest<{ iceServers: RTCIceServer[] }>('/api/webrtc/ice-servers', { token }),
};
