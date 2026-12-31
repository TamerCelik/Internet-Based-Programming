import { createAudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { Alert, Modal, ScrollView, Share, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { api, claimCode, type Contact, type Domain, type Session, type State } from '../api';
import { useCall } from '../call';
import { Avatar, Bar, brand, Btn, Card, Field, Row, showError, T, useTheme, type ThemeMode } from '../ui';
import { CallView } from './CallView';

const TABS = ['📊 Genel Bakış', '👨‍👩‍👧 Kişiler', '📱 QR & PIN', '⏱️ Süre & Ödül', '⚙️ Ayarlar'];
const AREAS: [Domain, string, string][] = [
  ['attention', '👀 Görsel Dikkat & Odaklanma', brand.grape],
  ['memory', '🧠 Görsel-Uzamsal Hafıza', brand.sky],
  ['logic', '🧩 Mantık Yürütme & Örüntü', brand.mint],
  ['language', '🗣️ Dil & Kavram Eşleştirme', brand.sun],
];
type Note = { id: number; contact_id: number; audio: string; created_at: string };

// Ebeveyn paneli ve aile üyesi ekranı (gelen arama + sesli notlar)
export function Parent({ session, onSession }: { session: Session; onSession: (s: Session | null) => void }) {
  const { c, mode, setMode } = useTheme();
  const member = session.kind === 'contact';
  const token = session.token;
  const [state, setState] = useState<State | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [tab, setTab] = useState(0);
  const [qr, setQr] = useState<{ code: string; title: string } | null>(null);
  const [pin, setPin] = useState('');
  const [form, setForm] = useState({ name: '', role: 'Aile Yakını', avatar: '👩', photo: null as string | null, isSelf: false });

  const load = async () => {
    try {
      setState(await api<State>('/state', { token }));
      setNotes(await api<Note[]>('/voice-notes', { token }));
    } catch (e: any) {
      if (e.status === 401) onSession(null);
      else showError(e);
    }
  };
  const call = useCall(session, load);
  useEffect(() => { load(); }, []);

  const act = async (fn: () => Promise<unknown>) => {
    try { await fn(); await load(); } catch (e) { showError(e); }
  };
  const settings = (body: object) => act(() => api('/settings', { method: 'PATCH', token, body }));
  const invite = (title: string, contactId?: number) =>
    act(async () => setQr({ title, code: (await api('/pairing', { token, body: { contactId } })).code }));

  if (!state) return <View style={{ padding: 30, gap: 12 }}><T>Yükleniyor…</T><Btn title="Tekrar Dene" onPress={load} /><Btn title="Çıkış" outline onPress={() => onSession(null)} /></View>;

  const me = state.contacts.find((x) => (member ? x.id === session.contactId : x.id === call.peer));
  if (call.status === 'calling' || call.status === 'connected')
    return <CallView call={call} title={state.childName} host={false} onClose={call.end} />;

  const playerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  useEffect(() => () => { try { playerRef.current?.remove(); } catch {} }, []);
  const play = (n: Note) => {
    try {
      const b64 = n.audio.split(',')[1];
      if (!b64) throw new Error('Geçersiz ses verisi');
      const file = new File(Paths.cache, `note-${n.id}.m4a`);
      file.create({ overwrite: true });
      file.write(b64, { encoding: 'base64' });
      try { playerRef.current?.remove(); } catch {}
      const player = createAudioPlayer(file.uri);
      playerRef.current = player;
      player.play();
    } catch (e) { showError(e); }
  };
  const voiceNotes = (
    <Card>
      <T size={18} bold>🎙️ Sesli Notlar</T>
      {notes.length === 0 && <T muted>Henüz not yok.</T>}
      {notes.map((n) => (
        <Row key={n.id}>
          <T style={{ flex: 1 }}>{state.contacts.find((x) => x.id === n.contact_id)?.name} • {new Date(n.created_at).toLocaleString('tr-TR')}</T>
          <Btn title="▶" onPress={() => play(n)} />
          <Btn title="✕" outline onPress={() => act(() => api(`/voice-notes/${n.id}`, { method: 'DELETE', token }))} />
        </Row>
      ))}
    </Card>
  );
  const incoming = (
    <Modal visible={call.status === 'incoming'} transparent animationType="fade">
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#000a' }}>
        <Card style={{ alignItems: 'center' }}>
          <T size={24} bold>📞 {state.childName} arıyor</T>
          <Row>
            <Btn title="Cevapla" color={brand.green} onPress={() => call.accept().catch(showError)} />
            <Btn title="Reddet" color={brand.coral} onPress={call.reject} />
          </Row>
        </Card>
      </View>
    </Modal>
  );

  if (member)
    return (
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
        {incoming}
        <T size={22} bold>Merhaba {me?.name} 👋</T>
        <T muted>{state.childName} sizi aradığında bu ekran çalar. Uygulamayı açık tutun.</T>
        {me && <Btn title={me.busy ? '⏳ Meşgul' : '🟢 Müsait'} color={me.busy ? brand.sun : brand.green} onPress={() => act(() => api(`/contacts/${me.id}`, { method: 'PATCH', token, body: { busy: !me.busy } }))} />}
        {voiceNotes}
        <Btn title="Bu cihazın eşleşmesini kaldır" outline onPress={() => onSession(null)} />
      </ScrollView>
    );

  const addContact = () =>
    act(async () => {
      await api('/contacts', { token, body: form });
      setForm({ name: '', role: 'Aile Yakını', avatar: '👩', photo: null, isSelf: false });
    });
  const pickPhoto = async () => {
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.3, base64: true });
      const a = r.assets?.[0];
      if (a?.base64) setForm((f) => ({ ...f, photo: `data:${a.mimeType === 'image/png' ? 'image/png' : 'image/jpeg'};base64,${a.base64}` }));
    } catch (e) {
      showError(e);
    }
  };
  const answered = AREAS.map(([d]) => state.stats[d]).filter((s) => s !== undefined);
  const avgMs = answered.length ? Math.round(answered.reduce((a, s) => a + s.ms * s.n, 0) / answered.reduce((a, s) => a + s.n, 0)) : null;

  return (
    <View style={{ flex: 1 }}>
      {incoming}
      <ScrollView horizontal style={{ flexGrow: 0, borderBottomWidth: 1, borderColor: c.border }} contentContainerStyle={{ gap: 8, padding: 10 }}>
        {TABS.map((t, i) => <Btn key={t} title={t} outline={tab !== i} onPress={() => setTab(i)} />)}
      </ScrollView>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }} keyboardShouldPersistTaps="handled">
        <T size={22} bold>Hoş Geldiniz, {state.parentName} 👋</T>
        <T muted>Çocuğunuz {state.childName} için aktif koruma ve adaptif gelişim açık.</T>

        {tab === 0 && (
          <>
            <Row>
              {[['Kalan Süre', `${Math.ceil(state.remainingSec / 60)} / ${state.dailyLimit} dk`], ['Ort. Seviye', `${(AREAS.reduce((a, [d]) => a + state.levels[d], 0) / 4).toFixed(1)} / 5`], ['Ort. Tepki', avgMs === null ? '—' : `${avgMs.toLocaleString('tr-TR')} ms`], ['Onaylı Kişi', `${state.contacts.length}`]].map(([k, v]) => (
                <Card key={k} style={{ flexGrow: 1, minWidth: '45%' }}><T size={11} bold muted>{k}</T><T size={24} bold color={brand.sky}>{v}</T></Card>
              ))}
            </Row>
            <Card>
              <T size={18} bold>Uyarlanabilir Bilişsel Gelişim</T>
              <T size={12} muted>Son 20 görevdeki doğruluk oranı</T>
              {AREAS.map(([d, label, color]) => (
                <View key={d} style={{ gap: 4 }}>
                  <Row style={{ justifyContent: 'space-between' }}><T bold>{label}</T><T bold color={color}>{state.stats[d] ? `%${state.stats[d].score}` : 'veri yok'} • Sv {state.levels[d]}</T></Row>
                  <Bar value={state.stats[d]?.score ?? 0} color={color} />
                </View>
              ))}
              <Btn title="📤 Pilot Verisini Dışa Aktar" outline onPress={() => act(async () => Share.share({ message: JSON.stringify(await api('/metrics/export', { token })) }))} />
            </Card>
            {voiceNotes}
          </>
        )}

        {tab === 1 && (
          <>
            <Card>
              <T size={18} bold>Yeni Onaylı Kişi Ekle</T>
              <Row>
                <Avatar person={form} size={72} />
                <Btn title="📷 Fotoğraf Seç" outline onPress={pickPhoto} />
              </Row>
              <Row>{['👩', '👨', '👵', '👴', '👧', '🧑'].map((a) => <Btn key={a} title={a} outline={form.avatar !== a || !!form.photo} onPress={() => setForm((f) => ({ ...f, avatar: a, photo: null }))} />)}</Row>
              <Field label="Görünen İsim" value={form.name} onChangeText={(name) => setForm((f) => ({ ...f, name }))} placeholder="Örn: Anneanne" />
              <Row>{['Ebeveyn', 'Büyükanne / Büyükbaba', 'Aile Yakını'].map((r) => <Btn key={r} title={r} outline={form.role !== r} onPress={() => setForm((f) => ({ ...f, role: r }))} />)}</Row>
              <Btn title={form.isSelf ? '✅ Bu kişi benim (aramalar bu telefona gelir)' : '⬜ Bu kişi benim'} outline onPress={() => setForm((f) => ({ ...f, isSelf: !f.isSelf }))} />
              <Btn title="+ Onaylı Listeye Ekle" disabled={!form.name.trim()} onPress={addContact} />
            </Card>
            {state.contacts.map((p: Contact) => (
              <Card key={p.id}>
                <Row><Avatar person={p} /><View style={{ flex: 1 }}><T bold size={16}>{p.name}</T><T size={12} muted>{p.role}{p.is_self ? ' • bu telefon' : ''}</T></View></Row>
                <Row>
                  <Btn title={p.busy ? '⏳ Meşgul' : '🟢 Müsait'} color={p.busy ? brand.sun : brand.green} onPress={() => act(() => api(`/contacts/${p.id}`, { method: 'PATCH', token, body: { busy: !p.busy } }))} />
                  {!p.is_self && <Btn title="Davet QR'ı" outline onPress={() => invite(`${p.name} için davet`, p.id)} />}
                  <Btn title="✕ Sil" color={brand.coral} onPress={() => Alert.alert('Silinsin mi?', p.name, [{ text: 'Vazgeç' }, { text: 'Sil', style: 'destructive', onPress: () => act(() => api(`/contacts/${p.id}`, { method: 'DELETE', token })) }])} />
                </Row>
              </Card>
            ))}
          </>
        )}

        {tab === 2 && (
          <>
            <Card>
              <T size={18} bold>Çocuk Tableti QR Eşleştirme</T>
              <T muted>Kod tek kullanımlıktır ve 10 dakika geçerlidir.</T>
              <Btn title="QR Kod Oluştur" color={brand.green} onPress={() => invite('Çocuk tableti')} />
              <Btn title="Eşleşmiş tabletin bağlantısını kaldır" outline onPress={() => act(() => api('/pairing/unpair', { token, body: {} }))} />
            </Card>
            <Card>
              <T size={18} bold>🔐 Kiosk PIN & Cihaz Kilidi</T>
              <Btn title={state.remoteLock ? '🔓 Kilidi Uzaktan Aç' : '🔒 Cihazı Tekrar Kilitle'} color={state.remoteLock ? brand.sun : brand.green} onPress={() => settings({ remoteLock: !state.remoteLock })} />
              <Field label="Yeni 4 Haneli PIN" keyboardType="number-pad" maxLength={4} secureTextEntry value={pin} onChangeText={setPin} />
              <Btn title="PIN Güncelle" disabled={pin.length !== 4} onPress={() => settings({ pin }).then(() => setPin(''))} />
              <Btn title="🧸 Bu Cihazı Çocuk Moduna Kilitle" outline onPress={async () => {
                try {
                  const { code } = await api('/pairing', { token, body: {} });
                  onSession(await claimCode(code));
                } catch (e) { showError(e); }
              }} />
            </Card>
          </>
        )}

        {tab === 3 && (
          <>
            <Card>
              <T size={18} bold>Günlük Temel Ekran Süresi: {state.dailyLimit} dk</T>
              <Row>{[10, 20, 30, 45, 60, 90, 120].map((m) => <Btn key={m} title={`${m}`} outline={state.dailyLimit !== m} onPress={() => settings({ dailyLimit: m })} />)}</Row>
              <T>Kalan: {Math.ceil(state.remainingSec / 60)} dk</T>
              <Row>
                <Btn title="⏳ Süreyi Bitir (test)" color={brand.coral} onPress={() => settings({ remaining: 'zero' })} />
                <Btn title="🔄 Süreyi Yenile" color={brand.green} onPress={() => settings({ remaining: 'reset' })} />
              </Row>
            </Card>
            <Card>
              <T size={18} bold>Zekâ Oyunu Süre Ödülü (3 doğru görev)</T>
              <Row>{[3, 5, 10, 15].map((m) => <Btn key={m} title={`+${m} dk`} color={brand.green} outline={state.bonusMinutes !== m} onPress={() => settings({ bonusMinutes: m })} />)}</Row>
            </Card>
          </>
        )}

        {tab === 4 && (
          <>
            <Card>
              <T size={18} bold>Görünüm</T>
              <Row>{(['system', 'light', 'dark'] as ThemeMode[]).map((m, i) => <Btn key={m} title={['💻 Sistem', '☀️ Açık', '🌙 Koyu'][i]} outline={mode !== m} onPress={() => setMode(m)} />)}</Row>
            </Card>
            <Card>
              <T size={18} bold>Pilot Araştırma Grubu</T>
              <Row>
                <Btn title="Uyarlanabilir" outline={state.studyGroup !== 'adaptive'} onPress={() => settings({ studyGroup: 'adaptive' })} />
                <Btn title="Sabit zorluk (kontrol)" outline={state.studyGroup !== 'fixed'} onPress={() => settings({ studyGroup: 'fixed' })} />
              </Row>
            </Card>
            <Card>
              <T size={18} bold>KVKK & Veri Güvenliği</T>
              <T>✅ Görüşmeler WebRTC ile şifrelenir, sunucuda kaydedilmez.</T>
              <T>✅ Reklam ve üçüncü parti takip SDK'sı yoktur.</T>
              <T>✅ Sesli notlar siz silene kadar sunucuda saklanır.</T>
              <Btn title="Hesabımı ve tüm verileri sil" color={brand.coral} onPress={() => Alert.alert('Tüm veriler silinecek', 'Bu işlem geri alınamaz.', [{ text: 'Vazgeç' }, { text: 'Sil', style: 'destructive', onPress: async () => { try { await api('/me', { method: 'DELETE', token }); onSession(null); } catch (e) { showError(e); } } }])} />
            </Card>
            <Btn title="🚪 Oturumu Kapat" outline onPress={() => onSession(null)} />
          </>
        )}
      </ScrollView>
      <Modal visible={!!qr} transparent onRequestClose={() => setQr(null)}>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#000a' }}>
          <Card style={{ alignItems: 'center' }}>
            <T bold size={18}>{qr?.title}</T>
            <View style={{ padding: 12, backgroundColor: '#fff' }}>{qr && <QRCode value={qr.code} size={220} />}</View>
            <T bold size={20}>{qr?.code}</T>
            <Btn title="Kapat" onPress={() => { setQr(null); load(); }} />
          </Card>
        </View>
      </Modal>
    </View>
  );
}
