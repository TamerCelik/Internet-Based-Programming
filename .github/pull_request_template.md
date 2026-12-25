## Özet (Summary)
<!-- Bu PR'da yapılan değişiklikleri, çözülen problemi veya eklenen özelliği kısaca açıklayın. -->

## İlgili Modül / Katman
- [ ] `backend/` (REST API, Prisma, KVKK Güvenlik, Socket.IO Sinyalizasyon, Adaptif Motor)
- [ ] `frontend/` (Çocuk Tek Tık Kiosk PWA, WebRTC + DataChannel, Oyunlar, Ebeveyn Paneli)
- [ ] `tests/` (Birim, API Entegrasyon, KVKK/Güvenlik, `< 2 sn` Performans, Playwright E2E)
- [ ] `.github/` veya `docs/` (CI/CD, Şablonlar, ER Diyagramı, SUS & Test Planı, Postman)

## Mimari, SOLID ve Kod Kalitesi Kontrol Listesi
- [ ] **Tek Sorumluluk & Modülerlik (SOLID):** İş mantığı, veri erişimi ve arayüz/route katmanları ayrıştırıldı.
- [ ] **300 Satır Limiti:** Değiştirilen/eklenen tüm kod dosyaları `<= 300` satır kuralına uyuyor (`node scripts/check-line-limit.mjs` geçti).
- [ ] **Atomic Commits:** Her mantıksal değişiklik Conventional Commits (`feat:`, `fix:`, `test:`, `refactor:`, `ci:`, `docs:`) standardında ayrı commit olarak atıldı.
- [ ] **Tip Güvenliği:** TypeScript `strict` modunda (`tsc --noEmit`) sıfır hata ile derleniyor.

## KVKK Veri Minimizasyonu ve Güvenlik Kontrolü
- [ ] Ses veya görüntü verisi sunucu/veritabanı tarafında **kesinlikle kaydedilmiyor**.
- [ ] Yetkilendirme (Parent JWT / Child `deviceTokenHash` / IDOR sahiplik kontrolü) doğrulandı.
- [ ] Hassas bilgiler (`.env`, gerçek çocuk kimlik verisi, üçüncü parti takipçi SDK) eklenmedi.

## Test ve Doğrulama Kanıtları (TÜBİTAK 2209-A)
<!-- Çalıştırılan test komutlarını ve sonuç özetini paylaşın. -->
```text
# Örnek test çıktısı:
```
