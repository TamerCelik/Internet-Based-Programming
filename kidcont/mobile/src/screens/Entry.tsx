import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ScrollView, Switch, View } from 'react-native';
import { api, claimCode, type Session } from '../api';
import { brand, Btn, Card, Field, Row, showError, T, useTheme, type ThemeMode } from '../ui';

export type Route = 'landing' | 'auth' | 'kid-activation' | 'member-activation';

export function Landing({ go }: { go: (r: Route) => void }) {
  const { mode, setMode } = useTheme();
  const themes: [ThemeMode, string][] = [['system', '💻 Sistem'], ['light', '☀️ Açık'], ['dark', '🌙 Koyu']];
  return (
    <ScrollView contentContainerStyle={{ padding: 18, gap: 16 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size={24} bold>KidCont</T>
        <Row>{themes.map(([m, label]) => <Btn key={m} title={label} outline={mode !== m} onPress={() => setMode(m)} style={{ paddingVertical: 7, paddingHorizontal: 9 }} />)}</Row>
      </Row>
      <T size={28} bold style={{ textAlign: 'center' }}>SIM Kart Gerektirmeyen <T size={28} bold color={brand.sky}>Tek Tıkla Güvenli</T> Aile İletişimi</T>
      <T muted style={{ textAlign: 'center' }}>Çocuklarınızın tabletlerinden yalnızca onayladığınız kişilere tek dokunuşla ulaşmasını sağlayın; ekran sürelerini uyarlanabilir zekâ oyunlarıyla bilişsel gelişime dönüştürün.</T>
      <Card>
        <T size={36}>🛡️</T>
        <T size={22} bold>Ebeveyn Girişi</T>
        <T muted>Onaylı kişi listesi oluşturun, ekran süresi sınırlarını belirleyin, QR kod üretin ve gelişim raporlarını izleyin.</T>
        <Btn title="Ebeveyn Olarak Devam Et →" onPress={() => go('auth')} />
      </Card>
      <Card>
        <T size={36}>🧸</T>
        <T size={22} bold>Çocuk Girişi (Tablet)</T>
        <T muted>Ebeveyn QR kodunu okutarak cihazı güvenli çocuk moduna kilitleyin. Çıkış yalnızca ebeveyn şifresiyle mümkündür.</T>
        <Btn title="Çocuk Cihazını Başlat →" color={brand.green} onPress={() => go('kid-activation')} />
      </Card>
      <Btn title="👵 Aile Üyesi Cihazı (davet QR'ı ile)" outline onPress={() => go('member-activation')} />
      <Row style={{ justifyContent: 'center' }}>
        {['📶 SIM Kart Gerekmez', '🔐 Şifreli WebRTC', '🧠 Adaptif Oyunlar', '🔒 PIN Kiosk Kilidi'].map((x) => <Card key={x} style={{ padding: 10 }}><T size={12} bold>{x}</T></Card>)}
      </Row>
    </ScrollView>
  );
}

export function Auth({ back, onSession }: { back: () => void; onSession: (s: Session) => void }) {
  const [register, setRegister] = useState(false);
  const [f, setF] = useState({ email: '', password: '', parentName: '', childName: '', childAge: '6', pin: '' });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = (k: keyof typeof f) => ({ value: f[k], onChangeText: (v: string) => setF((s) => ({ ...s, [k]: v })) });
  async function submit() {
    setBusy(true);
    try {
      const { token } = await api(register ? '/auth/register' : '/auth/login', { body: { ...f, childAge: Number(f.childAge), consent } });
      onSession({ kind: 'parent', token });
    } catch (e) {
      showError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Btn title="← Geri Dön" outline onPress={back} />
      <Card>
        <Row>
          <Btn title="Giriş Yap" outline={register} onPress={() => setRegister(false)} style={{ flex: 1 }} />
          <Btn title="Yeni Hesap Oluştur" outline={!register} onPress={() => setRegister(true)} style={{ flex: 1 }} />
        </Row>
        {register && (
          <>
            <Field label="Ebeveyn Adı" {...input('parentName')} />
            <Field label="Çocuğun Adı" {...input('childName')} />
            <Field label="Çocuk Yaşı (4-10)" keyboardType="number-pad" {...input('childAge')} />
            <Field label="Kiosk Çıkış PIN (4 hane)" keyboardType="number-pad" maxLength={4} {...input('pin')} />
          </>
        )}
        <Field label="E-Posta" keyboardType="email-address" autoCapitalize="none" {...input('email')} />
        <Field label="Şifre (en az 8 karakter)" secureTextEntry {...input('password')} />
        {register && (
          <Row style={{ flexWrap: 'nowrap' }}>
            <Switch value={consent} onValueChange={setConsent} />
            <T size={12} muted style={{ flex: 1 }}>6698 sayılı KVKK kapsamında görüşmelerin kaydedilmeyeceğini, gönderilen sesli notların siz silene kadar saklanacağını ve veri minimizasyonu ilkelerini onaylıyorum.</T>
          </Row>
        )}
        <Btn title={register ? 'Hesabı Oluştur ve Panele Git' : 'Ebeveyn Paneline Giriş Yap'} disabled={busy || (register && !consent)} onPress={submit} />
      </Card>
    </ScrollView>
  );
}

export function Activation({ member, back, onSession }: { member: boolean; back: () => void; onSession: (s: Session) => void }) {
  const [permission, ask] = useCameraPermissions();
  const [creds, setCreds] = useState(false);
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const locked = useRef(false);

  async function run(fn: () => Promise<Session>) {
    if (locked.current) return;
    locked.current = true;
    try {
      onSession(await fn());
    } catch (e) {
      showError(e);
      setTimeout(() => (locked.current = false), 2000);
    }
  }
  const withPassword = () =>
    run(async () => {
      const { token } = await api('/auth/login', { body: { email, password } });
      const pair = await api('/pairing', { token, body: {} });
      return claimCode(pair.code);
    });

  return (
    <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }} keyboardShouldPersistTaps="handled">
      <Btn title="← Ana Sayfa" outline onPress={back} />
      <Card>
        <T size={24} bold style={{ textAlign: 'center' }}>{member ? '👵 Aile Üyesi Cihazı' : '🦉 Çocuk Cihazını Eşleştir'}</T>
        <T muted style={{ textAlign: 'center' }}>Ebeveyn panelindeki QR kodu okutun veya altındaki kodu yazın.</T>
        {!member && (
          <Row>
            <Btn title="📷 QR Kod ile Bağla" color={brand.green} outline={creds} onPress={() => setCreds(false)} style={{ flex: 1 }} />
            <Btn title="🔑 Ebeveyn Bilgisi ile" color={brand.green} outline={!creds} onPress={() => setCreds(true)} style={{ flex: 1 }} />
          </Row>
        )}
        {creds ? (
          <>
            <Field label="Ebeveyn E-Postası" autoCapitalize="none" value={email} onChangeText={setEmail} />
            <Field label="Ebeveyn Şifresi" secureTextEntry value={password} onChangeText={setPassword} />
            <Btn title="🔒 Cihazı Çocuk Moduna Kilitle" color={brand.green} onPress={withPassword} />
          </>
        ) : (
          <>
            {permission?.granted ? (
              <View style={{ aspectRatio: 1, borderRadius: 24, overflow: 'hidden', borderWidth: 4, borderColor: brand.mint }}>
                <CameraView style={{ flex: 1 }} barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={({ data }) => run(() => claimCode(data))} />
              </View>
            ) : (
              <Btn title="Kamerayı Aç" color={brand.green} onPress={ask} />
            )}
            <Field label="Eşleştirme Kodu" autoCapitalize="characters" value={code} onChangeText={setCode} placeholder="KC-..." />
            <Btn title="Kodla Bağlan" color={brand.green} disabled={!code} onPress={() => run(() => claimCode(code))} />
          </>
        )}
      </Card>
    </ScrollView>
  );
}
