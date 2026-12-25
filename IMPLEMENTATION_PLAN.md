# Uygulama Geliştirme Planı (Implementation Plan)

**Proje Adı:** Telefon Hattı Gerektirmeyen Tek Tıkla Güvenli Ebeveyn-Çocuk Görüntülü İletişim ve Uyarlanabilir Kişisel Gelişim Platformu (TÜBİTAK 2209-A & İnternet Tabanlı Programlama Dersi Projesi)  
**GitHub Deposu:** [https://github.com/TamerCelik/Internet-Based-Programming](https://github.com/TamerCelik/Internet-Based-Programming)  
**Ekip Yapısı:** 3 Kişi — **Tamer Çelik** (Backend), **Cuma (Muayad Jumaah)** (Frontend), **Faruk Tazeoğlu** (Test/QA & CI)

> **Not:** Bu doküman, TÜBİTAK 2209-A araştırma önerisi formundaki tüm teknik ve pedagojik gereksinimleri karşılarken, **İnternet Tabanlı Programlama** dersi kapsamında her ekip üyesinin projeye **eşit, bağımsız ve GitHub üzerinden ölçülebilir** katkı sunmasını sağlamak amacıyla hazırlanmıştır.

---

## 1. Proje Özeti ve Temel Hedefler

Proje, SIM kartı veya telefon hattı bulunmayan Wi-Fi tabanlı cihazlarda (tablet/telefon/web) okul öncesi ve ilkokul çağındaki çocukların:
1. **Tek Tıkla Güvenli İletişim:** Okuma-yazma gerektirmeyen, büyük fotoğraflı butonlarla (Kiosk / PWA Kısayol) ebeveynlerine uçtan uca şifreli WebRTC görüntülü arama başlatabilmesini,
2. **Eş Zamanlı Ortak Etkinlik:** Görüşme sırasında WebRTC DataChannel üzerinden ebeveyn ve çocuğun aynı ekranda çizim yapabilmesini veya hafıza kartı eşleştirebilmesini,
3. **Akıllı Bekleme Modu:** Ebeveyn meşgul olduğunda çocuğun hayal kırıklığına uğramadan mini dikkat/hafıza görevleriyle vakit geçirebilmesini,
4. **Uyarlanabilir Kişisel Gelişim Motoru:** 2-yukarı 1-aşağı (*2-up 1-down*) psikofiziksel merdiven algoritması ile çocuğun tepki süresi (ms) ve doğruluk oranına göre zorluk seviyesini (1–5) dinamik ayarlayan zekâ oyunlarını (Dikkat, Hafıza, Mantık, Dil),
5. **Pozitif Ekran Geçişi ve Ebeveyn Paneli:** Süre dolduğunda ekranı sertçe kilitlemek yerine mini görevle pozitif geçiş sunmayı ve ebeveyn panelinden onaylı kişi listesi, süre limiti ile gelişim eğrisi takibi yapmayı,
6. **KVKK Veri Minimizasyonu:** Ses ve görüntünün sunucuda kesinlikle kaydedilmemesini, yalnızca minimum metadata tutulmasını ve PIN/açık rıza ile eşleştirme yapılmasını hedefler.

### Başarı Ölçütleri (TÜBİTAK Formu Referanslı)
- **Arama Kurulum Süresi:** `< 2 saniye`
- **Kullanılabilirlik (SUS Ölçeği):** `>= 75 puan`
- **Kritik Hata Sayısı:** `0`
- **Güvenlik:** Üçüncü parti reklam/takipçi SDK yok, medya kaydı yok, yetkisiz erişim engelli.

---

## 2. Teknoloji Yığını ve Sistem Mimarisi

İnternet Tabanlı Programlama dersi ile tam uyumlu olması ve tabletlerde ana ekrana **Tek Tıkla Kısayol (PWA + Tam Ekran/Kiosk)** olarak kurulabilmesi için modern bir **Web/PWA + Node.js + WebRTC** monorepo mimarisi önerilmektedir *(ileride gerekirse Capacitor/React Native ile doğrudan Android APK'ya paketlenebilir)*:

| Katman | Teknoloji | Gerekçe |
| :--- | :--- | :--- |
| **Frontend (Çocuk & Ebeveyn UI)** | React (Vite) + TypeScript + Tailwind CSS + PWA | Hızlı geliştirme, tablet/mobil uyumluluk, ana ekrana kısayol (widget/kiosk deneyimi) |
| **Backend (REST API & Signaling)** | Node.js + Express + TypeScript + Socket.IO | TÜBİTAK formundaki Node.js + WebSocket gereksinimiyle birebir uyumlu |
| **Gerçek Zamanlı İletişim** | WebRTC (`RTCPeerConnection` + `RTCDataChannel`) + STUN/TURN (Coturn) | Hat gerektirmeyen P2P şifreli ses/görüntü ve eş zamanlı oyun veri kanalı |
| **Veritabanı** | PostgreSQL + Prisma ORM | İlişkisel şema, tip güvenliği, kolay migration ve seed yönetimi |
| **Test & QA & CI** | Jest + Supertest (API), Vitest + Playwright (E2E), GitHub Actions | Otomatik testler, API kontrat doğrulaması ve her PR'da kalite kontrolü |

### Mimari Akış Diyagramı

```mermaid
flowchart LR
    subgraph ClientChild["Çocuk Arayüzü (Tablet / PWA Kiosk)"]
        C_UI["Tek Tık Arama & Oyunlar"]
        C_RTC["WebRTC Media + DataChannel"]
    end

    subgraph ClientParent["Ebeveyn Arayüzü (Web / Mobil)"]
        P_UI["Ebeveyn Paneli & Analitik"]
        P_RTC["WebRTC Media + DataChannel"]
    end

    subgraph Backend["Backend (Node.js + Express + Socket.IO)"]
        API["REST API (Auth, Eşleştirme, Adaptif Motor, Analitik)"]
        SIG["WebSocket Sinyalizasyon Sunucusu"]
    end

    DB[("PostgreSQL (KVKK Minimum Veri)")]
    TURN["STUN / TURN Sunucusu"]

    C_UI <-->|"HTTPS / REST"| API
    P_UI <-->|"HTTPS / REST"| API
    API <--> DB

    C_RTC <-->|"WSS (Offer/Answer/ICE)"| SIG
    P_RTC <-->|"WSS (Offer/Answer/ICE)"| SIG
    C_RTC <==>|"P2P Şifreli Ses/Görüntü + Ortak Oyun"| P_RTC
    C_RTC -.->|"NAT Yedek (B Planı)"| TURN
    P_RTC -.->|"NAT Yedek (B Planı)"| TURN
```

---

## 3. Depo (Monorepo) Klasör Yapısı

Üç kişinin tek bir GitHub deposunda (`Internet-Based-Programming`) birbirinin kodunu ezmeden (merge conflict yaşamadan) çalışabilmesi için klasörler net biçimde ayrılmıştır:

```text
Internet-Based-Programming/
├── .github/
│   ├── workflows/
│   │   └── ci.yml                 # [Test/QA - Faruk Tazeoğlu] Otomatik lint, birim ve entegrasyon testleri
│   └── pull_request_template.md   # [Test/QA - Faruk Tazeoğlu] PR kontrol listesi şablonu
├── backend/                       # [Backend - Tamer Çelik]
│   ├── prisma/                    # schema.prisma, migrations, seed.ts
│   ├── src/
│   │   ├── config/                # env, db, cors, stun/turn ayarları
│   │   ├── middleware/            # JWT auth, ebeveyn PIN, rate-limit, KVKK log filtresi
│   │   ├── modules/
│   │   │   ├── auth/              # Kayıt, giriş, açık rıza (KVKK)
│   │   │   ├── pairing/           # QR / 6 haneli güvenli cihaz eşleştirme
│   │   │   ├── contacts/          # Onaylı kişi listesi yönetimi
│   │   │   ├── adaptive/          # 2-yukarı 1-aşağı adaptif zorluk motoru
│   │   │   ├── screentime/        # Kullanım süresi & pozitif geçiş kuralları
│   │   │   └── analytics/         # Ebeveyn gelişim eğrisi verileri
│   │   ├── signaling/             # Socket.IO WebRTC sinyalizasyon & meşgul durumu
│   │   ├── app.ts
│   │   └── server.ts
│   └── package.json
├── frontend/                      # [Frontend - Cuma (Muayad Jumaah)]
│   ├── public/                    # PWA manifest.json, ikonlar
│   ├── src/
│   │   ├── api/                   # Axios/Fetch servisleri & Socket istemcisi
│   │   ├── components/            # Ortak çocuk/ebeveyn bileşenleri
│   │   ├── pages/
│   │   │   ├── child/             # Tek tık widget/kiosk, bekleme modu, oyunlar
│   │   │   ├── parent/            # Dashboard, kişi yönetimi, analitik grafikler
│   │   │   └── call/              # WebRTC görüntülü görüşme & ortak çizim/hafıza alanı
│   │   ├── hooks/                 # useWebRTC, useDataChannel, useScreenTime
│   │   └── App.tsx
│   └── package.json
├── tests/                         # [Test/QA - Faruk Tazeoğlu]
│   ├── backend/                   # Jest + Supertest API & adaptif algoritma testleri
│   ├── e2e/                       # Playwright uçtan uca kullanıcı akış testleri
│   ├── security/                  # KVKK, yetkisiz erişim & rate-limit test senaryoları
│   └── performance/               # WebRTC arama kurulum süresi (<2 sn) ölçüm scriptleri
├── docs/                          # [Ortak + Faruk Tazeoğlu]
│   ├── API_CONTRACT.md            # REST & WebSocket sözleşmesi
│   ├── ER_DIAGRAM.md              # Veritabanı şeması
│   ├── TEST_PLAN_AND_SUS.md       # Test senaryoları, hata raporları, SUS ölçeği formu
│   └── postman_collection.json    # Hazır API test koleksiyonu
├── IMPLEMENTATION_PLAN.md         # Bu doküman
└── README.md                      # Kurulum, çalıştırma ve ekip katkı özeti
```

---

## 4. Ekip Rolleri ve Detaylı Görev Dağılımı

Hocanın değerlendirmesinde **herkesin projeye somut ve GitHub üzerinden izlenebilir katkısı** olması kritik olduğundan görevler aşağıdaki şekilde dengelenmiştir:

### A. Backend Geliştirici — **Tamer Çelik** (`backend/` sorumlusu)
1. **Altyapı & Veritabanı:** Node.js + Express + TypeScript kurulumu, PostgreSQL + Prisma ile KVKK veri minimizasyonuna uygun ER şeması (`parents`, `children`, `pairing_codes`, `approved_contacts`, `game_sessions`, `screen_time_rules`, `call_logs`).
2. **Kimlik Doğrulama & KVKK Güvenliği:** Ebeveyn kayıt/giriş (JWT + bcrypt), ebeveyn paneli PIN doğrulama, KVKK açık rıza zaman damgası, `helmet`, `cors` ve `express-rate-limit` korumaları.
3. **Güvenli Cihaz Eşleştirme:** 5 dakika geçerli tek kullanımlık 6 haneli kod / QR token üretimi ve çocuk cihazına güvenli oturum (device token) atama.
4. **WebRTC Sinyalizasyon Sunucusu (`Socket.IO`):**
   - Oda/kullanıcı çevrimiçi-meşgul durumu yönetimi (`call:initiate`, `call:busy`, `call:accept`, `call:reject`, `call:end`).
   - WebRTC `offer`, `answer` ve `ice-candidate` paketlerinin güvenli iletimi (yalnızca eşleştirilmiş cihazlar arası).
   - STUN/TURN konfigürasyon endpoint'i.
5. **Uyarlanabilir Kişisel Gelişim Motoru (2-Yukarı 1-Aşağı Algoritması):**
   - Çocuğun her görevdeki doğruluk durumunu ve tepki süresini (ms) kaydeden servis.
   - **Algoritma kuralı:** Art arda 2 doğru (ve hedef tepki süresi içinde) cevapta zorluk `+1` (max 5), 1 yanlış cevapta zorluk `-1` (min 1) olacak şekilde bir sonraki görevin zorluk düzeyini dinamik hesaplama.
6. **Pozitif Ekran Geçişi & Analitik API:** Günlük süre kontrolü, mini görev tamamlandığında ek süre tanımlama ve ebeveyn paneli için haftalık gelişim eğrisi (doğruluk %, ortalama tepki süresi, kategori bazlı ilerleme) endpoint'leri.

---

### B. Frontend Geliştirici — **Cuma (Muayad Jumaah)** (`frontend/` sorumlusu)
1. **Tasarım Sistemi & Çocuk-Bilgisayar Etkileşimi (CCI):** Okuma-yazma bilmeyen çocuklar için büyük dokunma hedefleri (`>= 64px`), yüksek kontrast, sade ikonlar ve sesli/görsel geri bildirimler.
2. **PWA & Tek Tıkla Kiosk Ekranı:**
   - Çocuk ana ekranı: Sadece onaylı kişilerin büyük fotoğraflı arama kartları (tek dokunuşla arama başlatma).
   - Kiosk / Kilit Koruması: Tam ekran modu ve ebeveyn ayarlarına çıkışta 4 haneli PIN koruması.
   - `manifest.json` ve Service Worker ile tablet ana ekranına kısayol olarak eklenebilme.
3. **Cihaz Eşleştirme Ekranı:** Ebeveyn tarafında QR kod / 6 haneli kod oluşturma, çocuk tarafında kod girme veya QR tarama ekranı.
4. **WebRTC Görüntülü Arama & Akıllı Bekleme Modu:**
   - Yerel/uzak video akışı, büyük kırmızı kapatma butonu, kamera/mikrofon kontrolü.
   - Ebeveyn `busy` (meşgul) dönerse çocuğu otomatik olarak **Akıllı Bekleme Modu**'na yönlendirme (mini dikkat/hafıza aktivitesi).
5. **Görüşme İçi Ortak Etkinlik Alanı (`RTCDataChannel`):**
   - Görüntülü görüşme sürerken aynı ekranda eş zamanlı **Ortak Çizim Tahtası (Canvas)** ve **Hafıza Kartı Eşleştirme** oyunu (hamleler P2P DataChannel üzerinden anlık senkronize edilir).
6. **Uyarlanabilir Zekâ Oyunları & Pozitif Ekran Geçişi:**
   - Dikkat, Görsel-Uzamsal Hafıza, Mantık Yürütme ve Dil alanlarında 1–5 zorluk seviyesine göre dinamik içerik gösteren oyun bileşenleri.
   - Süre dolduğunda yumuşak geçişli "1 mini görevi tamamla, +5 dk kazan / dinlenmeye geç" ekranı.
7. **Ebeveyn Yönetim & Analitik Paneli:** Onaylı kişi ekleme/silme, süre limiti belirleme ve çocuğun gelişim eğrisini gösteren grafikler (Chart.js / Recharts).

---

### C. Test, QA, DevOps & Dokümantasyon Sorumlusu — **Faruk Tazeoğlu** (`tests/`, `.github/`, `docs/` sorumlusu)
> **Önemli:** Test sorumlusunun GitHub katkı grafiğinin (Commits & PRs) güçlü olması için tüm testler **kod olarak** repoya eklenecek ve CI pipeline'ı bu kişi yönetecektir.

1. **CI/CD & Kalite Altyapısı:**
   - `.github/workflows/ci.yml` dosyasının hazırlanması (her Push ve PR'da backend/frontend build + testlerin otomatik çalışması).
   - Pull Request şablonu ve GitHub Issues üzerinde hata (bug) etiketleme/takip yönetimi.
2. **Backend API & Algoritma Otomatik Testleri (`tests/backend/`):**
   - `Jest + Supertest` ile Auth, Cihaz Eşleştirme, Onaylı Kişi Listesi ve Analitik endpoint testleri.
   - **Adaptif Motor Birim Testleri:** 2-yukarı 1-aşağı algoritmasının tüm sınır durumlarını (seviye 1 altına düşmeme, seviye 5 üstüne çıkmama, tepki süresi eşiği) doğrulayan test suiti.
3. **Güvenlik & KVKK Doğrulama Testleri (`tests/security/`):**
   - Eşleştirilmemiş cihazın arama başlatamaması / başka çocuğun verisine erişememesi (IDOR / Yetkisiz erişim testleri).
   - Rate-limit, geçersiz JWT, süresi dolmuş QR eşleştirme kodu testleri.
   - KVKK Veri Minimizasyonu denetim raporu (sunucuda medya dosyası veya gereksiz kişisel veri tutulmadığının doğrulanması).
4. **Uçtan Uca (E2E) & Kullanılabilirlik Testleri (`tests/e2e/`):**
   - `Playwright` ile uçtan uca senaryolar: Ebeveyn girişi → Cihaz eşleştirme → Çocuk tek tık arama → Oyun oynama → Ebeveyn panelinde skorun görünmesi.
   - Farklı tablet/mobil ekran boyutlarında (responsive) dokunma hedefi ve taşma testleri.
5. **WebRTC Performans Testleri (`tests/performance/`):**
   - Arama kurulum süresinin `< 2 saniye` hedefini karşılayıp karşılamadığını ölçen test scripti ve raporlama.
6. **API Dokümantasyonu & Pilot Test (SUS) Hazırlığı (`docs/`):**
   - Güncel `postman_collection.json` ve `TEST_PLAN_AND_SUS.md` (Sistem Kullanılabilirlik Ölçeği anket şablonu, test sonuç tablosu ve hata raporu özeti).

---

## 5. Temel Veritabanı Şeması (KVKK Veri Minimizasyonu)

Sadece işlevsellik için zorunlu olan minimum veriler tutulur; ses/görüntü kaydı kesinlikle yoktur:

- `parents`: `id`, `email`, `password_hash`, `pin_hash`, `kvkk_consent_at`, `created_at`
- `children`: `id`, `parent_id`, `nickname` *(gerçek tam ad zorunlu değil)*, `age_group`, `current_difficulty_level (1-5)`, `device_token_hash`
- `pairing_codes`: `id`, `parent_id`, `child_id`, `code (6 hane)`, `expires_at`, `used_at`
- `approved_contacts`: `id`, `child_id`, `display_name`, `avatar_url`, `target_user_id`, `is_active`
- `game_sessions`: `id`, `child_id`, `category (attention|memory|logic|language)`, `difficulty_level`, `is_correct`, `reaction_time_ms`, `created_at`
- `screen_time_rules`: `id`, `child_id`, `daily_limit_minutes`, `used_today_minutes`, `bonus_minutes_earned`
- `call_logs`: `id`, `caller_child_id`, `callee_parent_id`, `status (completed|busy|missed)`, `setup_duration_ms`, `started_at`, `ended_at` *(yalnızca istatistiksel metadata)*

---

## 6. API ve WebSocket Sözleşmesi (Paralel Çalışma İçin)

Frontend ve Backend'in birbirini beklemeden paralel ilerleyebilmesi için temel kontrat ilk hafta sabitlenir:

### REST API Endpoint'leri
| Metot | Endpoint | Açıklama |
| :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Ebeveyn kaydı (KVKK onayı zorunlu) |
| `POST` | `/api/auth/login` | Ebeveyn girişi (JWT döner) |
| `POST` | `/api/auth/verify-pin` | Kiosk çıkış / ebeveyn ayarları PIN doğrulama |
| `POST` | `/api/pairing/generate` | Çocuk cihazı için 6 haneli kod / QR token üretimi |
| `POST` | `/api/pairing/claim` | Çocuk cihazının kodu girip güvenli token alması |
| `GET/POST/DELETE` | `/api/contacts` | Çocuk ekranındaki onaylı kişi kartlarını yönetme |
| `POST` | `/api/adaptive/submit` | Oyun cevabı + `reaction_time_ms` gönderir, yeni `difficulty_level` döner |
| `GET` | `/api/adaptive/next-task` | Çocuğun güncel zorluk seviyesine uygun görev verisi döner |
| `GET/PATCH` | `/api/screentime/:childId` | Günlük süre durumu ve pozitif görevle ek süre kazanımı |
| `GET` | `/api/analytics/:childId` | Ebeveyn paneli gelişim eğrisi ve tepki süresi özetleri |

### WebSocket (Socket.IO) Sinyalizasyon Event'leri
- **Otomatik Kimlik Doğrulama ve Oda Katılımı (`handshake auth.token`):** İstemci `io(url, { auth: { token } })` ile bağlandığında `authenticateSocketMiddleware` ebeveyn JWT'sini veya çocuk aktif `deviceTokenHash` özetini doğrular ve soketi otomatik olarak `parent:<id>` / `child:<id>` odasına dahil eder *(ayrı bir `user:register` event'i gerekmez; bkz. `docs/API_CONTRACT.md`)*.
- `parent:set-busy` — Ebeveyn meşguliyet durumunu açar/kapatır
- `call:initiate` — Çocuğun tek tıkla onaylı ebeveyni araması
- `call:busy` — Ebeveyn meşgulse çocuk tarafında **Akıllı Bekleme Modu** tetiklenmesi
- `call:accept` / `call:reject` / `call:end` — Arama yaşam döngüsü
- `webrtc:offer` / `webrtc:answer` / `webrtc:ice-candidate` — P2P bağlantı kurulumu

---

## 7. Sprint Bazlı Uygulama Takvimi (4 Sprint / 8 Haftalık Çekirdek Plan)

Ders dönemine uygun, her sprint sonunda çalışan bir çıktı üreten 2'şer haftalık çevik (Agile) plan:

### Sprint 1 (Hafta 1–2): Kurulum, Mimari, Auth ve Cihaz Eşleştirme
- **Tamer (Backend):** Monorepo & Express/Prisma/PostgreSQL kurulumu, Auth + KVKK rıza + PIN doğrulama, QR/Kod eşleştirme API'leri.
- **Cuma (Frontend):** React + Vite + Tailwind + PWA kurulumu, Ebeveyn giriş/kayıt, Cihaz eşleştirme ekranı, Çocuk ana ekranı taslağı.
- **Faruk (Test/QA):** GitHub Actions CI (`ci.yml`) kurulumu, PR şablonu, `docs/API_CONTRACT.md` & Postman koleksiyonu, Auth + Eşleştirme Jest/Supertest testleri.
- **Sprint 1 Çıktısı:** Ebeveyn kayıt olup kod üretebilir, çocuk cihazı eşleşebilir ve CI tüm testleri yeşil geçirir.

### Sprint 2 (Hafta 3–4): Tek Tıkla WebRTC Görüntülü Arama & Akıllı Bekleme Modu
- **Tamer (Backend):** Socket.IO sinyalizasyon sunucusu, çevrimiçi/meşgul durumu yönetimi, STUN/TURN ayarları, `call_logs` (setup süresi ölçümü dahil).
- **Cuma (Frontend):** Çocuk Tek Tıkla Arama ekranı (Kiosk/Tam Ekran + PIN çıkış koruması), WebRTC görüntülü görüşme arayüzü, Ebeveyn meşgulken Akıllı Bekleme Modu.
- **Faruk (Test/QA):** Socket sinyalizasyon entegrasyon testleri, yetkisiz arama güvenlik testleri, WebRTC kurulum süresi (`< 2 sn`) ölçüm testi, ilk bug raporu.
- **Sprint 2 Çıktısı:** İki cihaz arasında telefon hattı olmadan tek tıkla şifreli görüntülü arama çalışır.

### Sprint 3 (Hafta 5–6): Ortak Etkinlik (DataChannel) & Uyarlanabilir Zekâ Oyunları
- **Tamer (Backend):** 2-yukarı 1-aşağı adaptif zorluk motoru API'si, görev üreteci/veri modeli, Pozitif Ekran Süresi yönetimi API'si.
- **Cuma (Frontend):** Görüşme içi `RTCDataChannel` ortak çizim/hafıza kartı alanı, 4 kategoride adaptif oyun ekranları, Pozitif Ekran Geçişi arayüzü.
- **Faruk (Test/QA):** Adaptif algoritma sınır-durum birim testleri, Playwright E2E oyun ve eşleştirme akışı testleri, tablet/mobil ekran uyumluluk testleri.
- **Sprint 3 Çıktısı:** Görüşme içi ortak etkinlik ve performansa göre zorluğu değişen oyun motoru uçtan uca çalışır.

### Sprint 4 (Hafta 7–8): Ebeveyn Analitik Paneli, KVKK Denetimi ve Final Sunum
- **Tamer (Backend):** Ebeveyn analitik raporlama API'leri, performans optimizasyonu, Docker/VPS veya bulut deployment hazırlığı.
- **Cuma (Frontend):** Ebeveyn analitik grafik paneli (gelişim eğrisi, tepki süresi iyileşmesi), UI/UX son cilalama, PWA kurulum testi.
- **Faruk (Test/QA):** Tam E2E regresyon testi, KVKK & Güvenlik son denetim raporu, SUS pilot test şablonu ve final test raporu (`docs/TEST_PLAN_AND_SUS.md`), `README.md` final dokümantasyonu.
- **Sprint 4 Çıktısı:** Tüm testlerden geçmiş (`0 kritik hata`), canlı/demo ortamda çalışan tam sürüm ve raporlar.

---

## 8. GitHub İş Akışı ve Katkı Kuralları (Önemli!)

Hocanın **GitHub Insights → Contributors** ekranında 3 kişinin de düzenli ve anlamlı katkısını görebilmesi için aşağıdaki kurallara kesinlikle uyulacaktır:

### 1. Branch (Dal) Stratejisi
- `main`: Sadece çalışan, testten geçmiş kararlı sürümler (doğrudan push **yasak**).
- `develop`: Ekibin birleşme (entegrasyon) dalı.
- Özellik dalları her zaman `develop` üzerinden açılır:
  - Backend (Tamer Çelik): `feat/backend-auth`, `feat/backend-signaling`, `feat/backend-adaptive-engine`
  - Frontend (Cuma): `feat/frontend-kiosk-ui`, `feat/frontend-webrtc-call`, `feat/frontend-parent-dashboard`
  - Test/QA (Faruk Tazeoğlu): `ci/github-actions`, `test/backend-auth-api`, `test/e2e-call-flow`, `docs/test-plan`

### 2. Commit Mesajı Standardı (Conventional Commits)
Her ekip üyesi **kendi GitHub hesabıyla** sık ve anlamlı commit atar:
- `feat(backend): add 2-up 1-down adaptive difficulty service`
- `feat(frontend): implement child one-tap kiosk screen`
- `test(e2e): add playwright test for parent-child pairing flow`
- `fix(webrtc): handle ice candidate queuing before remote description`
- `docs(kvkk): add data minimization verification checklist`

### 3. Pull Request (PR) ve Code Review Kuralı
- Bir görev bittiğinde ilgili branch'ten `develop` dalına **Pull Request** açılır.
- GitHub Actions CI testleri yeşil olmalıdır.
- En az **1 ekip arkadaşı** kodu inceleyip onayladıktan (*Approve*) sonra merge edilir.
- **Kesin Kural:** Kimse başka bir arkadaşının kodunu kendi bilgisayarından commit/push etmemelidir.

---

## 9. Başlangıç Adımları (Ekibin İlk Gün Yapacakları)

1. **Repo Sahibi (Tamer):**
   - `https://github.com/TamerCelik/Internet-Based-Programming` reposunda **Settings → Collaborators** kısmından diğer 2 ekip arkadaşını davet eder.
   - `develop` branch'ini oluşturur ve `main` branch'i için Branch Protection (PR zorunluluğu) açar.
   - Bu `IMPLEMENTATION_PLAN.md` dosyasını ve boş klasör iskeletini (`backend/`, `frontend/`, `tests/`, `docs/`) repoya ekler.
2. **Tüm Ekip Üyeleri (Kendi Bilgisayarlarında):**
   ```bash
   git clone https://github.com/TamerCelik/Internet-Based-Programming.git
   cd Internet-Based-Programming
   git checkout develop
   # Kendi görev dalını aç (örnek):
   git checkout -b feat/backend-setup
   ```
3. **GitHub Issues & Projects:**
   - Yukarıdaki Sprint 1–4 maddeleri GitHub Issues olarak açılır ve her issue ilgili kişiye (*Assignee*) atanır. Böylece proje takibi tamamen şeffaf olur.
