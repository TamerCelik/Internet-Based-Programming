# Güvenli Ebeveyn-Çocuk Görüntülü İletişim ve Uyarlanabilir Kişisel Gelişim Platformu

**Ders:** İnternet Tabanlı Programlama  
**Proje Referansı:** TÜBİTAK 2209-A — *Telefon Hattı Gerektirmeyen Tek Tıkla Güvenli Ebeveyn-Çocuk Görüntülü İletişim ve Uyarlanabilir Kişisel Gelişim Platformunun Geliştirilmesi*

## Ekip ve Görev Dağılımı

| Üye | Rol | Sorumlu Olduğu Alan |
| :--- | :--- | :--- |
| **Tamer Çelik** | Backend Geliştirici | `backend/` — REST API, PostgreSQL/Prisma, KVKK Güvenlik, Socket.IO WebRTC Sinyalizasyon, Adaptif Motor |
| **Cuma (Muayad Jumaah)** | Frontend Geliştirici | `frontend/` — Çocuk Tek Tık Kiosk/PWA UI, WebRTC Görüşme & DataChannel Ortak Alan, Ebeveyn Analitik Paneli |
| **Faruk Tazeoğlu** | Test, QA & CI Sorumlusu | `tests/`, `.github/`, `docs/` — GitHub Actions CI, API/Algoritma/E2E/Güvenlik Testleri, SUS & Test Raporları |

Detaylı yol haritası, sprint planı ve GitHub iş akışı için [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) dosyasını inceleyin.

---

## Hızlı Başlangıç (Backend)

### 1. Veritabanı (PostgreSQL)
Yerel PostgreSQL sunucunuzu kullanabilir veya Docker ile başlatabilirsiniz:
```bash
docker compose up -d
```

### 2. Backend Kurulumu ve Çalıştırma
```bash
cd backend
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run prisma:seed
npm run dev
```

Sunucu varsayılan olarak `http://localhost:4000` adresinde çalışır. Sağlık kontrolü: `GET http://localhost:4000/api/health`.  
*(Yerel PostgreSQL olmadan hızlı test/demo için `USE_IN_MEMORY_DB=true npm run dev` kullanılabilir.)*

---

## Hızlı Başlangıç (Frontend PWA)

```bash
cd frontend
npm install
npm run dev
```

Uygulama varsayılan olarak `http://localhost:5173` adresinde açılır (`VITE_API_URL` ile backend adresi özelleştirilebilir). Production derlemesi için `npm run typecheck && npm run build`.

---

## Test, QA ve Kalite Kapıları

```bash
# 1. SOLID <= 300 satır modülerlik denetimi (tüm monorepo)
node scripts/check-line-limit.mjs

# 2. Birim, REST API, KVKK/IDOR Güvenlik ve < 2000 ms WebRTC Performans Testleri (Vitest)
cd tests && npm install
USE_IN_MEMORY_DB=true npm run test:ci

# 3. Uçtan Uca Çoklu Cihaz Tarayıcı Testleri (Playwright Chromium)
npx playwright install chromium
npm run test:e2e
```

### CI/CD Kalite Kapıları (`.github/workflows/ci.yml`)
Her Push ve Pull Request üzerinde GitHub Actions otomatik olarak iki paralel kalite kapısı çalıştırır:
1. **Backend & PostgreSQL 16:** `<= 300` satır sınırı, Prisma şema senkronizasyonu (`postgres:16-alpine`), TypeScript `strict` derleme ve tüm Vitest birim/API/güvenlik/performans testleri.
2. **Frontend PWA & Playwright E2E:** Vite + TypeScript `strict` production build ve gerçek Chromium üzerinde uçtan uca çoklu cihaz E2E testleri.

---

## TÜBİTAK 2209-A Doğrulanmış Başarı Ölçütleri

| Ölçüt | Hedef | Doğrulanan Sonuç |
| :--- | :--- | :--- |
| **WebRTC Arama Kurulum Süresi** | `< 2000 ms` | **`avg = 3 ms`, `p95 = 13 ms`** (`10` tam el sıkışma) |
| **Kritik Hata Sayısı** | `0` | **`0` hata** (`33/33` Vitest + `3/3` Playwright E2E PASS) |
| **KVKK Veri Minimizasyonu & Unutulma Hakkı** | Medya kaydı yok, PIN ile geçmiş silme | Otomatik şema, IDOR ve `/api/privacy` testleriyle doğrulandı |
| **CCI Erişilebilirlik & Modülerlik** | Dokunma hedefi `>= 64px`, dosya `<= 300` satır | Playwright `boundingBox` ve CI `check-line-limit` PASS |

---

## Dokümantasyon ve Sözleşmeler
- API & WebSocket Sözleşmesi: [docs/API_CONTRACT.md](./docs/API_CONTRACT.md)
- Veritabanı ER Diyagramı & KVKK Matrisi: [docs/ER_DIAGRAM.md](./docs/ER_DIAGRAM.md)
- Test Planı, Bug Denetimi & SUS Ölçeği: [docs/TEST_PLAN_AND_SUS.md](./docs/TEST_PLAN_AND_SUS.md)
- Postman API Koleksiyonu (v2.1): [docs/postman_collection.json](./docs/postman_collection.json)
