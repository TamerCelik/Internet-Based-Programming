# Veritabanı Varlık-İlişki (ER) Diyagramı ve KVKK Veri Minimizasyonu Raporu

Bu doküman, **TÜBİTAK 2209-A** projesi kapsamında geliştirilen platformun PostgreSQL (`Prisma ORM`) veri modelini ve **6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK)** kapsamında uygulanan *Veri Minimizasyonu* ve *Tasarımdan İtibaren Gizlilik (Privacy by Design)* ilkelerini belgeler.

---

## 1. Varlık-İlişki (ER) Diyagramı

```mermaid
erDiagram
    PARENT ||--o{ CHILD : "manages (Cascade)"
    PARENT ||--o{ PAIRING_CODE : "generates (Cascade)"
    PARENT ||--o{ APPROVED_CONTACT : "targeted_by (Cascade)"
    PARENT ||--o{ CALL_LOG : "receives (Cascade)"

    CHILD ||--o{ PAIRING_CODE : "paired_via (Cascade)"
    CHILD ||--o{ APPROVED_CONTACT : "allowed_to_call (Cascade)"
    CHILD ||--o{ GAME_SESSION : "plays (Cascade)"
    CHILD ||--o| SCREEN_TIME_RULE : "governed_by (Cascade)"
    CHILD ||--o{ CALL_LOG : "initiates (Cascade)"

    PARENT {
        uuid id PK
        string email UK
        string passwordHash
        string pinHash
        string displayName
        datetime kvkkConsentAt
        datetime createdAt
        datetime updatedAt
    }

    CHILD {
        uuid id PK
        uuid parentId FK
        string nickname
        string ageGroup
        int currentDifficultyLevel
        int consecutiveCorrect
        string deviceTokenHash
        datetime createdAt
        datetime updatedAt
    }

    PAIRING_CODE {
        uuid id PK
        uuid parentId FK
        uuid childId FK
        string code UK
        datetime expiresAt
        datetime usedAt
        datetime createdAt
    }

    APPROVED_CONTACT {
        uuid id PK
        uuid childId FK
        uuid targetParentId FK
        string displayName
        string avatarUrl
        boolean isActive
        datetime createdAt
    }

    GAME_SESSION {
        uuid id PK
        uuid childId FK
        enum category
        int difficultyLevel
        boolean isCorrect
        int reactionTimeMs
        datetime createdAt
    }

    SCREEN_TIME_RULE {
        uuid id PK
        uuid childId FK_UK
        int dailyLimitMinutes
        int usedTodayMinutes
        int bonusMinutesEarned
        datetime lastResetDate
        datetime updatedAt
    }

    CALL_LOG {
        uuid id PK
        uuid childId FK
        uuid parentId FK
        enum status
        int setupDurationMs
        datetime startedAt
        datetime endedAt
    }
```

---

## 2. KVKK Veri Minimizasyonu ve Güvenlik Gerekçelendirme Tablosu

| Tablo | Tutulan Veriler | Kesinlikle Tutulmayan Veriler | KVKK & Güvenlik Tedbiri |
| :--- | :--- | :--- | :--- |
| **`Parent`** | E-posta, `bcrypt` şifre özeti, `bcrypt` 4 haneli PIN özeti, görünen ad, `kvkkConsentAt` | Açık metin şifre/PIN, T.C. Kimlik No, telefon numarası, adres | `kvkkConsent: true` olmadan kayıt reddedilir; açık rıza zaman damgası saklanır. |
| **`Child`** | Yalnızca takma ad (`nickname`), yaş aralığı (`3-5`, `6-8`, `9-11`), zorluk seviyesi (`1-5`), `deviceTokenHash` | Gerçek ad-soyad, doğum tarihi, okul bilgisi, konum, biyometrik fotoğraf | Cihaz token'ı açık metin yerine **SHA-256** özeti (`deviceTokenHash`) ile doğrulanır; yeni eşleşmede eski cihaz anında iptal olur. |
| **`PairingCode`** | 6 haneli tek kullanımlık kod, `expiresAt` (5 dk), `usedAt` | Kalıcı cihaz donanım kimliği (IMEI / MAC) | Süresi dolan (`410 Gone`) veya kullanılmış (`usedAt != null`) kodlar tekrar kullanılamaz. |
| **`ApprovedContact`** | Ebeveyn onaylı hedef hesap bağı (`childId + targetParentId`), kart başlığı | Rehber/kişi listesi dışa aktarımı | Çocuk yalnızca `isActive = true` olan onaylı kişilere arama başlatabilir ve WebRTC sinyali gönderebilir. |
| **`GameSession`** | Kategori (`ATTENTION`, `MEMORY`, `LOGIC`, `LANGUAGE`), zorluk, doğruluk, `reactionTimeMs` | Ekran kaydı, mikrofon sesi, kamera görüntüsü | Yalnızca 2-yukarı 1-aşağı adaptif motoru ve 14 günlük gelişim eğrisi için sayısal metrik tutulur. |
| **`ScreenTimeRule`** | Günlük limit, kullanılan dakika, pozitif görev bonusu (maks. +15 dk/gün) | Arka plan uygulama izleme verisi | Yeni UTC gününde sayaçlar otomatik sıfırlanır; sert kilit yerine pozitif geçiş uygulanır. |
| **`CallLog`** | Çağrı durumu (`INITIATED`, `COMPLETED`, `BUSY`, `MISSED`, `REJECTED`), `setupDurationMs` | **Ses/görüntü kaydı, metin/çizim içeriği, IP adresi** | WebRTC medya ve `RTCDataChannel` verileri uçtan uca şifreli P2P akar; sunucu yalnızca `< 2000 ms` kurulum süresi istatistiğini saklar. |

---

## 3. Silme ve Unutulma Hakkı (`onDelete: Cascade`)

Tüm alt tablolarda (`Child`, `PairingCode`, `ApprovedContact`, `GameSession`, `ScreenTimeRule`, `CallLog`) `onDelete: Cascade` ilişkisi tanımlanmıştır. Bir ebeveyn hesabını veya çocuk profilini sildiğinde ilişkili tüm oturum, eşleştirme ve istatistik kayıtları veritabanından kalıcı ve atomik olarak temizlenir.
