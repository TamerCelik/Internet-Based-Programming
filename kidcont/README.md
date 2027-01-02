# KidCont (Android Native Kiosk & Widget Mobil Prototipi)

> **Mimari Konumlandırma:** Bu dizin (`kidcont/`), ana teslimat olan tam testli `backend/` + `frontend/` PWA platformuna ek olarak Android LockTask (kiosk) ve ana ekran widget kabiliyetlerini doğrulamak üzere geliştirilen **bağımsız mobil prototip** yığınıdır.
>
> **KVKK Veri Minimizasyonu:** Sunucu tarafında hiçbir sesli veya görüntülü kayıt (`voice_notes` vb.) tutulmaz; `helmet`, `cors` ve üretimde HTTPS/TLS zorunluluğu aktiftir.

React Native (Expo) uygulaması, Node.js (Express) sunucusu, PostgreSQL, WebSocket sinyalizasyon, WebRTC ve coturn.

## 1. Sunucu
Docker kurulu bir Linux sunucuda:

    cp .env.example .env      # değerleri doldurun
    docker compose up -d

- Açık portlar: 3478 (TCP/UDP), 49152-65535 (UDP, TURN) ve API için HTTPS.
- API 3000 portunda düz HTTP çalışır. Gerçek kullanımda önüne HTTPS ters vekil (ör. Caddy) koyun.

## 2. Uygulama (Android)
Gerekenler: Node 22, Android Studio, USB hata ayıklaması açık bir cihaz.

    cd mobile
    cp .env.example .env      # EXPO_PUBLIC_API_URL = sunucu adresiniz
    npm install
    npx expo run:android

Expo Go ile **açılmaz** (WebRTC ve kiosk yerel kod içerir). Geliştirme derlemesinde yerel ağdaki `http://BILGISAYAR_IP:3000` adresi kullanılabilir.

## 3. Deneme sırası
1. Ebeveyn telefonunda hesap açın, "Kişiler" sekmesinden kişi ekleyin. Kendiniz için "Bu kişi benim" seçin.
2. "QR & PIN" sekmesinde QR oluşturun, tablette "Çocuk Girişi" ile okutun.
3. Diğer aile üyeleri: kişi kartında "Davet QR'ı", o telefonda "Aile Üyesi Cihazı".
4. Tablette ana ekrana KidCont widget'ını ekleyin (kiosk kilidi açıkken eklenemez, önce kilidi uzaktan açın).

## 4. Tam cihaz kilidi
Normalde Android yalnızca "ekran sabitleme" yapar ve tuş birleşimiyle çıkılabilir. Tam kilit için, hesap eklenmemiş (sıfırlanmış) tablette:

    adb shell dpm set-device-owner com.kidcont.app/expo.modules.kidcontkiosk.KidcontAdminReceiver

## 5. Testler
    cd server
    npm install
    DATABASE_URL=postgres://... npm test   # DİKKAT: tabloları boşaltır, ayrı bir test veritabanı kullanın

## Doğrulananlar
- Sunucu testleri (3/3): kayıt, eşleştirme, oyun ve ödül, PIN, ekran süresi, sinyalizasyon, aileler arası yalıtım, veri silme.
- Uygulama: TypeScript tip denetimi ve Android JavaScript paketi hatasız.

## Henüz doğrulanmayanlar
- APK derlenmedi ve uygulama hiçbir cihazda çalıştırılmadı.
- Kotlin kodu (widget, kiosk) derlenmedi.
- Görüntülü görüşme gerçek cihazlar arasında denenmedi; `react-native-webrtc` paketinin bu React Native sürümüyle uyumu ilk derlemede görülecek.
- "Arama kurulumu < 2 saniye" hedefi ölçülmedi (uygulama süreyi kaydeder).

## Bilinen sınırlar
- Aranan telefonda uygulama açık olmalı. Kapalıyken çalması için bildirim servisi (FCM) eklenmeli.
- Kiosktan PIN ile çıkış internet bağlantısı ister.
- iOS'ta widget ve kiosk yok; kilit için Kılavuzlu Erişim kullanılabilir.
- Prototipteki Fredoka yazı tipi, animasyonlar, sesler ve konfeti aktarılmadı.
- Soru havuzu küçüktür (özellikle dil oyunu); pilot öncesi pedagojik uzman görüşüyle genişletin.
- Dışa aktarma aile bazındadır; SUS anketi uygulamada yoktur.
