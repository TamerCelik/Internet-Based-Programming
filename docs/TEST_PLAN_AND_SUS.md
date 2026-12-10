# Test Stratejisi, QA Hata Denetimi ve Sistem Kullanılabilirlik Ölçeği (SUS) Raporu

**Proje:** Telefon Hattı Gerektirmeyen Tek Tıkla Güvenli Ebeveyn-Çocuk Görüntülü İletişim ve Uyarlanabilir Kişisel Gelişim Platformu (TÜBİTAK 2209-A)  
**Test & QA Sorumlusu:** Faruk Tazeoğlu (`Faruk-T`)

---

## 1. TÜBİTAK 2209-A Başarı Ölçütleri ve Doğrulama Matrisi

| Başarı Ölçütü | Hedef Eşik | Otomatik Test Karşılığı | Durum |
| :--- | :--- | :--- | :--- |
| **WebRTC Arama Kurulum Süresi** | `< 2000 ms` (`< 2 sn`) | `tests/performance/webrtc-setup.perf.test.ts` | Doğrulandı |
| **Kritik Güvenlik / Çalışma Zamanı Hatası** | `0 Kritik Hata` | `tests/security/*` + `tests/backend/*` + `tests/e2e/*` | Doğrulandı |
| **KVKK Veri Minimizasyonu** | Medya kaydı yok, açık rıza zorunlu | `tests/security/kvkk-minimization.test.ts` | Doğrulandı |
| **Modülerlik & Kod Kalitesi** | SOLID + Dosya başına `<= 300` satır | `scripts/check-line-limit.mjs` (CI Kalite Kapısı) | Doğrulandı |
| **Kullanılabilirlik (SUS) & CCI** | `SUS >= 75` ve dokunma hedefi `>= 64px` | `tests/e2e/kiosk-and-cci.e2e.spec.ts` + SUS Formu | Hazır / Doğrulandı |

---

## 2. Test Piramidi ve Kapsam

1. **Birim Testleri (`tests/backend/adaptive.engine.test.ts`):**
   - *2-Yukarı 1-Aşağı (Leek, 2001)* psikofiziksel merdiven algoritmasının alt sınır (`Seviye 1`), üst sınır (`Seviye 5`), hedef tepki süresi içi/dışı doğru yanıtlar ve görev parametresi üretimi (`itemCount`, `timeLimitSec`) sınır durumlarını doğrular.
2. **REST API Entegrasyon Testleri (`tests/backend/*.api.test.ts`):**
   - Ebeveyn kaydı (KVKK rızası zorunluluğu), giriş, 4 haneli PIN doğrulama, çocuk profili oluşturma, 6 haneli tek kullanımlık eşleştirme kodu üretme/kullanma, onaylı kişi yönetimi, pozitif ekran geçişi (`+5 dk` bonus, maks. `+15 dk/gün`) ve 14 günlük analitik gelişim eğrisi hesaplamalarını uçtan uca test eder.
3. **Güvenlik ve KVKK Denetim Testleri (`tests/security/*.test.ts`):**
   - **IDOR Koruması:** Başka bir ebeveynin başka çocuğa ait analitik, kişi listesi, ekran süresi veya adaptif görev verisine erişememesi (`403` / `404`).
   - **Cihaz İptali (`deviceTokenHash`):** Çocuk tableti yeniden eşleştirildiğinde eski cihazdaki JWT'nin hem REST API hem Socket.IO üzerinde anında geçersiz kılınması (`401`).
   - **Sinyalizasyon ACL:** Onaylı kişi listesinde bulunmayan yabancı bir hesabın `call:initiate`, `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate` veya `call:end` paketlerini enjekte edememesi.
   - **Brute-Force Koruması:** 4 haneli PIN ve 6 haneli eşleştirme uç noktalarında ardışık hatalı denemelerde `429 Too Many Requests` dönülmesi.
4. **Performans Testleri (`tests/performance/webrtc-setup.perf.test.ts`):**
   - Eşzamanlı Socket.IO istemcileri arasında `call:initiate → call:incoming → call:accept → call:accepted → webrtc:offer/answer` el sıkışma süresini ölçer ve P95 / ortalama kurulum süresinin `< 2000 ms` altında kaldığını kanıtlar.
5. **Uçtan Uca (Playwright E2E) ve CCI Testleri (`tests/e2e/*.spec.ts`):**
   - Gerçek tarayıcıda Ebeveyn Kayıt → Çocuk Eşleştirme → Çocuk Tek Tık Kiosk Arama & Akıllı Bekleme Modu → Uyarlanabilir Oyun & Pozitif Ekran Geçişi → Ebeveyn Analitik Paneli akışını ve çocuk butonlarının `>= 64px` erişilebilirlik kuralını doğrular.

---

## 3. QA Kod Denetiminde Tespit Edilip Kapatılan Bulgular (Bug Log)

| Kod | Önem | Tespit Edilen Bulgu | Çözüm Özeti |
| :--- | :--- | :--- | :--- |
| **BUG-01** | Kritik | `socket.ts` içinde `webrtc:offer/answer/ice-candidate` paketlerinde onaylı kişi kontrolü yoktu. | `SignalingService` katmanında `canExchangeSignaling` ACL kontrolü ve Zod şema doğrulaması eklendi. |
| **BUG-02** | Kritik | `call:accept`, `call:reject` ve `call:end` üzerinde `CallLog` sahiplik (IDOR) doğrulaması eksikti. | Çağrı kaydı güncellenmeden önce `parentId` / `childId` taraf doğrulaması zorunlu kılındı. |
| **BUG-03** | Kritik | `Child.deviceTokenHash` veritabanına yazılıp `auth.middleware.ts` ve Socket auth'ta kontrol edilmiyordu. | Gelen çocuk token'ının SHA-256 özeti aktif `deviceTokenHash` ile karşılaştırılır hale getirildi. |
| **BUG-04** | Yüksek | `/api/auth/verify-pin` ve `/api/pairing/claim` için özel brute-force rate-limit yoktu; `randomInt` üst sınırı `999999` idi. | Özel `sensitiveEndpointLimiter` eklendi, `randomInt(100000, 1000000)` düzeltildi ve eski aktif kodlar iptal edildi. |
| **BUG-05** | Orta | `adaptive.engine.ts` yavaş doğru cevapta `consecutiveCorrect = 0` iken sayacı `1`'e yükseltiyordu. | Yavaş doğru cevapta mevcut seri artırılmadan korunacak (`Math.min(consecutiveCorrect, 1)`) şekilde düzeltildi. |

---

## 4. Sistem Kullanılabilirlik Ölçeği (SUS) Pilot Değerlendirme Formu

Her madde **1 (Kesinlikle Katılmıyorum)** ile **5 (Kesinlikle Katılıyorum)** arasında puanlanır:

| # | Değerlendirme Maddesi (Ebeveyn & CCI Gözlemci Formu) | Puan (1–5) |
| :-: | :--- | :-: |
| 1 | Çocuğumla güvenli iletişim ve gelişim takibi için bu platformu sıkça kullanmak isterim. | `[ ]` |
| 2 | Platformu gereksiz yere karmaşık buldum. *(Ters madde)* | `[ ]` |
| 3 | Tek tıkla arama kiosk ekranının ve ebeveyn panelinin kullanımını çok kolay buldum. | `[ ]` |
| 4 | Sistemi kullanabilmek için teknik bir uzmanın desteğine ihtiyaç duyarım. *(Ters madde)* | `[ ]` |
| 5 | Görüntülü iletişim, ortak etkinlik ve uyarlanabilir oyun modüllerinin çok iyi entegre edildiğini düşündüm. | `[ ]` |
| 6 | Platformda çok fazla tutarsızlık olduğunu düşündüm. *(Ters madde)* | `[ ]` |
| 7 | Okuma-yazma bilmeyen çocukların ve ebeveynlerin bu sistemi kullanmayı çok hızlı öğreneceğini düşünüyorum. | `[ ]` |
| 8 | Sistemi kullanmayı çok hantal/yorucu buldum. *(Ters madde)* | `[ ]` |
| 9 | Çocuk kilidi (PIN), onaylı kişi listesi ve pozitif ekran geçişi sayesinde sistemi kullanırken kendimi çok güvende hissettim. | `[ ]` |
| 10 | Sistemi kullanmaya başlamadan önce (QR/6 haneli eşleştirme dahil) çok fazla şey öğrenmem gerekti. *(Ters madde)* | `[ ]` |

### SUS Hesaplama Yöntemi
- Tek numaralı maddeler ($1, 3, 5, 7, 9$): $\text{Katkı} = \text{Puan} - 1$
- Çift numaralı maddeler ($2, 4, 6, 8, 10$): $\text{Katkı} = 5 - \text{Puan}$
- $\text{Toplam SUS Puanı} = 2.5 \times \sum_{i=1}^{10} \text{Katkı}_i$ (Hedef kabul eşiği: **`>= 75.0 / 100`**)
