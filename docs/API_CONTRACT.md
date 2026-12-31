# API ve WebSocket Sözleşmesi (Backend → Frontend & Test)

**Base URL:** `http://localhost:4000`  
**Auth Header:** `Authorization: Bearer <token>` (Ebeveyn JWT veya Çocuk Device JWT)

---

## 1. Sağlık ve WebRTC Konfigürasyonu
- `GET /api/health` — Sunucu durumunu döner (`200 OK`).
- `GET /api/webrtc/ice-servers` *(Auth)* — STUN/TURN sunucu listesini (`iceServers`) döner.

## 2. Kimlik Doğrulama (`/api/auth`)
- `POST /api/auth/register`
  - Body: `{ "email": "anne@example.com", "password": "Password123", "pin": "1234", "displayName": "Anne", "kvkkConsent": true }`
  - Response (`201`): `{ parent, token }`
- `POST /api/auth/login`
  - Body: `{ "email": "anne@example.com", "password": "Password123" }`
  - Response (`200`): `{ parent, token }`
- `POST /api/auth/verify-pin` *(Parent Auth)*
  - Body: `{ "pin": "1234" }`
  - Response (`200`): `{ verified: true }`
- `GET /api/auth/me` *(Parent Auth)* — Giriş yapan ebeveyn profilini döner.

## 3. Çocuk Profili ve QR/Kod Eşleştirme (`/api/pairing`)
- `POST /api/pairing/children` *(Parent Auth)*
  - Body: `{ "nickname": "Ali", "ageGroup": "6-8", "dailyLimitMinutes": 45 }`
  - Response (`201`): `{ child }`
- `GET /api/pairing/children` *(Parent Auth)* — Ebeveynin tüm çocuk profillerini listeler.
- `POST /api/pairing/generate` *(Parent Auth)*
  - Body: `{ "childId": "<uuid>" }`
  - Response (`201`): `{ code: "482910", expiresAt, qrPayload }` (5 dakika geçerli, tek kullanımlık)
- `POST /api/pairing/claim` *(Public)*
  - Body: `{ "code": "482910" }`
  - Response (`200`): `{ deviceToken, child }`

## 4. Onaylı Kişi Listesi (`/api/contacts`)
- `GET /api/contacts` *(Child Auth veya Parent Auth + `?childId=<uuid>`)* — Onaylı kişi kartlarını döner.
- `POST /api/contacts` *(Parent Auth)*
  - Body: `{ "childId": "<uuid>", "targetParentEmail": "baba@example.com", "displayName": "Baba", "avatarUrl": "https://..." }`
- `DELETE /api/contacts/:contactId` *(Parent Auth)* — Kişiyi pasif hale getirir.

## 5. Uyarlanabilir Kişisel Gelişim Motoru (`/api/adaptive`)
- `GET /api/adaptive/next-task?category=ATTENTION` *(Child veya Parent Auth)*
  - Kategoriler: `ATTENTION`, `MEMORY`, `LOGIC`, `LANGUAGE`
  - Response (`200`): `{ task: { taskId, category, difficultyLevel, prompt, timeLimitSec, payload } }` (oynanabilir seçenekler/kartlar/örüntü ile)
- `GET /api/adaptive/smart-wait-task` *(Child veya Parent Auth)*
  - Ebeveyn meşgulken (`call:busy`) Akıllı Bekleme Modu için düşük stresli mini görev döner.
- `POST /api/adaptive/submit` *(Child veya Parent Auth)*
  - Body: `{ "category": "MEMORY", "isCorrect": true, "reactionTimeMs": 3200 }` *(Ebeveyn çağırıyorsa `childId` eklenir)*
  - Response (`201`): `{ session, adaptive: { nextLevel, nextConsecutiveCorrect, adjustment, reason }, child, nextTask }`

## 6. Pozitif Ekran Geçişi ve Süre Yönetimi (`/api/screentime`)
- `GET /api/screentime/:childId` *(Child veya Parent Auth)* — `remainingMinutes` ve `needsPositiveTransition` döner.
- `PATCH /api/screentime/:childId/limit` *(Parent Auth)* — `{ "dailyLimitMinutes": 60 }`
- `POST /api/screentime/:childId/usage` *(Child veya Parent Auth)* — `{ "minutesUsed": 5 }`
- `POST /api/screentime/:childId/bonus` *(Child veya Parent Auth)* — `{ "bonusMinutes": 5 }` (Mini görev sonrası günlük max +15 dk)

## 7. Ebeveyn Analitik Paneli (`/api/analytics`)
- `GET /api/analytics/:childId` *(Parent Auth)* — Son 14 gün özet metrikleri, kategori bazlı başarı, günlük gelişim eğrisi (`developmentCurve`) ve ortalama WebRTC arama kurulum süresi (`avgCallSetupMs`).
- `GET /api/analytics/:childId/recommendations` *(Parent Auth)* — Güçlü/geliştirilebilir kategori tespiti, tepki süresi iyileşme yüzdesi ve pedagojik öneri.
- `GET /api/analytics/:childId/export` *(Parent Auth)* — KVKK anonimleştirilmiş pilot araştırma veri dışa aktarımı (PII ve medya kaydı içermez).

## 8. Arama Geçmişi ve WebRTC SLA Metrikleri (`/api/calls`)
- `GET /api/calls/:childId?limit=25` *(Parent Auth)* — Çocuğun arama metadata kayıtları, Akıllı Bekleme tetiklenme sayısı ve `< 2000 ms` kurulum SLA başarı yüzdesi.
- `PATCH /api/calls/:callId/setup-metrics` *(Child veya Parent Auth — IDOR korumalı)* — Body: `{ "setupDurationMs": 1240 }` — Gerçek WebRTC bağlantı kurulum süresini kaydeder.

## 9. KVKK Veri Yönetimi ve Cihaz Güvenliği (`/api/privacy`)
- `GET /api/privacy/summary` *(Parent Auth)* — 6698 sayılı KVKK şeffaflık özeti (medya kaydı kapalı, tutulan metadata sayıları).
- `DELETE /api/privacy/children/:childId/history` *(Parent Auth)* — Body: `{ "pin": "1234" }` — Çocuğa ait oyun ve arama geçmişini kalıcı siler (Unutulma Hakkı).
- `POST /api/privacy/children/:childId/revoke-device` *(Parent Auth)* — Kayıp/değişen çocuk tabletinin eşleşmesini anında iptal eder.

---

## 10. WebSocket (Socket.IO) Sinyalizasyon Event'leri

Bağlantı: `io('http://localhost:4000', { auth: { token: '<jwt_or_device_token>' } })`

| Event | Yön | Payload | Açıklama |
| :--- | :--- | :--- | :--- |
| `parent:set-busy` | Parent → Server | `{ isBusy: boolean }` | Ebeveyn meşgul durumunu açar/kapatır |
| `call:initiate` | Child → Server | `{ targetParentId }` | Çocuk tek tıkla onaylı ebeveyni arar |
| `call:incoming` | Server → Parent | `{ callId, childId, startedAt }` | Ebeveyne gelen arama bildirimi |
| `call:busy` | Server → Child | `{ callId, parentId, smartWaitMode: true }` | Akıllı Bekleme Modu tetiklenir |
| `call:accept` | Parent → Server | `{ callId, childId, setupDurationMs? }` | Ebeveyn aramayı kabul eder |
| `call:accepted` | Server → Child | `{ callId, parentId }` | Çocuğa aramanın kabul edildiği bildirilir |
| `call:reject` | Parent → Server | `{ callId, childId, reason? }` | Ebeveyn reddeder → çocukta bekleme modu |
| `call:end` | Client → Server | `{ callId?, targetRole, targetId }` | Görüşme sonlandırılır |
| `call:ended` | Server → Peer | `{ callId? }` | Karşı tarafa görüşmenin bittiği bildirilir |
| `webrtc:offer` | Peer ↔ Server ↔ Peer | `{ targetRole, targetId, sdp, callId? }` | WebRTC SDP Offer değişimi |
| `webrtc:answer` | Peer ↔ Server ↔ Peer | `{ targetRole, targetId, sdp, callId? }` | WebRTC SDP Answer değişimi |
| `webrtc:ice-candidate` | Peer ↔ Server ↔ Peer | `{ targetRole, targetId, candidate }` | WebRTC ICE adayı değişimi |
