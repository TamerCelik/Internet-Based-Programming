import { AudioModule, RecordingPresets, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { File } from 'expo-file-system';
import * as Speech from 'expo-speech';
import { useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { startKiosk, stopKiosk, updateWidget } from '../../modules/kidcont-kiosk';
import { api, type Contact, type Domain, type Session, type State } from '../api';
import { useCall } from '../call';
import { Avatar, Bar, brand, Btn, Card, Row, showError, T, useTheme } from '../ui';
import { CallView } from './CallView';

type Screen = 'home' | 'games' | 'solo';
type Question = { title: string; sub: string; options: string[]; preview?: string[]; previewMs?: number; speak?: string; level: number };

export function Kid({ session, onSession, onExit, deepCall, clearDeepCall }: {
  session: Session; onSession: (s: Session | null) => void; onExit: () => void;
  deepCall: number | null; clearDeepCall: () => void;
}) {
  const { c } = useTheme();
  const token = session.token;
  const [state, setState] = useState<State | null>(null);
  const [screen, setScreen] = useState<Screen>('home');
  const [pin, setPin] = useState<string | null>(null);
  const [pinError, setPinError] = useState('');
  const homeSince = useRef(Date.now());
  const initiateMs = useRef(0);

  const load = async () => {
    try {
      const s = await api<State>('/state', { token });
      setState(s);
      updateWidget(s.contacts);
    } catch (e: any) {
      if (e.status === 401) { stopKiosk(); onSession(null); }
    }
  };
  const call = useCall(session, load);
  const inCall = call.status === 'calling' || call.status === 'connected';
  const inCallRef = useRef(inCall);
  inCallRef.current = inCall;

  useEffect(() => {
    load();
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    const beat = setInterval(async () => {
      if (AppState.currentState !== 'active') return;
      try {
        const r = await api('/screentime/beat', { token, body: { paused: inCallRef.current } });
        setState((s) => s && { ...s, remainingSec: r.remainingSec });
      } catch {}
    }, 10_000);
    return () => { back.remove(); clearInterval(beat); };
  }, []);

  useEffect(() => {
    if (!state) return;
    state.remoteLock ? startKiosk() : stopKiosk();
  }, [state?.remoteLock]);

  useEffect(() => { if (call.status === 'idle') homeSince.current = Date.now(); }, [call.status]);

  const dial = (p: Contact) => {
    initiateMs.current = Date.now() - homeSince.current;
    call.start(p.id);
  };
  useEffect(() => {
    if (deepCall === null || !state) return;
    const p = state.contacts.find((x) => x.id === deepCall);
    clearDeepCall();
    if (!p || inCall) return;
    const id = setTimeout(() => dial(p), 800); // sinyal bağlantısı kurulsun
    return () => clearTimeout(id);
  }, [deepCall, state]);
  useEffect(() => {
    if (call.setupMs !== null) api('/metrics/call', { token, body: { initiateMs: Math.min(initiateMs.current, 3_600_000), setupMs: call.setupMs } }).catch(() => {});
  }, [call.setupMs]);

  const home = () => { homeSince.current = Date.now(); setScreen('home'); if (call.status !== 'idle') call.end(); };

  async function exit(code: string) {
    try {
      await api('/kiosk/exit', { token, body: { pin: code } });
      stopKiosk();
      setPin(null);
      onExit();
    } catch (e: any) {
      setPin('');
      setPinError(e.message);
    }
  }
  const press = (d: string) => {
    const next = (pin ?? '') + d;
    if (next.length > 4) return;
    setPin(next);
    setPinError('');
    if (next.length === 4) exit(next);
  };

  if (!state) return <View style={{ padding: 30, gap: 12 }}><T>Bağlanılıyor…</T><Btn title="Tekrar Dene" onPress={load} /></View>;
  const person = state.contacts.find((x) => x.id === call.peer);
  const minutes = Math.ceil(state.remainingSec / 60);
  const timeUp = state.remainingSec <= 0;

  let body;
  if (inCall || screen === 'solo')
    body = <CallView call={call} host title={inCall ? `${person?.name}${call.status === 'calling' ? ' aranıyor…' : ''}` : 'Bilge Baykuş'} onClose={home} />;
  else if (screen === 'games') body = <Games token={token} state={state} onChange={load} />;
  else if (call.status === 'busy' && person) body = <Busy token={token} person={person} play={() => { call.end(); setScreen('games'); }} back={home} />;
  else if (timeUp)
    body = (
      <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
        <Card style={{ borderColor: brand.sun, borderWidth: 4, alignItems: 'center' }}>
          <Text style={{ fontSize: 64 }}>🌟</Text>
          <T size={26} bold>Günlük Süren Doldu!</T>
          <T style={{ textAlign: 'center' }}>Ama üzülme! 3 zekâ oyununu çözerek hemen +{state.bonusMinutes} Dakika Ek Süre kazanabilir veya aileni arayabilirsin.</T>
          <Btn title={`🧩 Oyun Çöz (+${state.bonusMinutes} Dk)`} color={brand.green} onPress={() => setScreen('games')} />
        </Card>
        <Contacts list={state.contacts} dial={dial} />
      </ScrollView>
    );
  else
    body = (
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
        <Card>
          <T size={26} bold>🦉 Merhaba {state.childName}! 👋</T>
          <T muted size={16}>Konuşmak istediğin kişinin fotoğrafına dokun, hemen bağlanalım!</T>
        </Card>
        <T size={20} bold>📞 Ailemle Görüntülü Konuş</T>
        <Contacts list={state.contacts} dial={dial} />
        <Btn title={`🧩 Zekâ Oyunları Oyna • +${state.bonusMinutes} dk kazan`} color={brand.green} onPress={() => setScreen('games')} />
        <Btn title="🎨 Çizim & Hikâye" color={brand.sun} onPress={() => setScreen('solo')} />
      </ScrollView>
    );

  return (
    <View style={{ flex: 1, backgroundColor: c.kid }}>
      <Row style={{ padding: 12, justifyContent: 'space-between', borderBottomWidth: 1, borderColor: c.border }}>
        <Btn title={state.remoteLock ? '🔒 Ebeveyn Çıkışı' : '🔓 Kilit Açık (Çıkış)'} outline onPress={() => (state.remoteLock ? (setPin(''), setPinError('')) : exit(''))} />
        {(screen !== 'home' || call.status === 'busy') && !inCall && <Btn title="🏠 Ana Ekran" color={brand.sun} onPress={home} />}
        <View style={{ width: 110, gap: 4 }}>
          <T bold color={brand.green}>⏳ {minutes} dk</T>
          <Bar value={(state.remainingSec / (state.dailyLimit * 60)) * 100} color={brand.mint} />
        </View>
      </Row>
      {body}
      <Modal visible={pin !== null} transparent onRequestClose={() => setPin(null)}>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#000c' }}>
          <Card style={{ width: 300, alignItems: 'center', borderColor: brand.sun, borderWidth: 2 }}>
            <T size={22} bold>🔐 Ebeveyn Çıkış Kilidi</T>
            <T size={28} bold>{'●'.repeat(pin?.length ?? 0) + '○'.repeat(4 - (pin?.length ?? 0))}</T>
            <Row style={{ width: 240, justifyContent: 'center' }}>
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Vazgeç', '0', 'Sil'].map((k) => (
                <Btn key={k} title={k} outline style={{ width: 72 }} onPress={() => (k === 'Vazgeç' ? setPin(null) : k === 'Sil' ? setPin('') : press(k))} />
              ))}
            </Row>
            <T size={12} bold color={brand.coral}>{pinError}</T>
          </Card>
        </View>
      </Modal>
    </View>
  );
}

function Contacts({ list, dial }: { list: Contact[]; dial: (c: Contact) => void }) {
  const { c } = useTheme();
  if (!list.length) return <T muted>Henüz onaylı kişi yok. Ebeveynin panelden eklemeli.</T>;
  return (
    <Row style={{ justifyContent: 'center', gap: 14 }}>
      {list.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={`${p.name} ara`} onPress={() => dial(p)} style={({ pressed }) => ({ width: 160, padding: 14, borderRadius: 32, alignItems: 'center', gap: 8, backgroundColor: c.surface, borderWidth: 2, borderColor: c.border, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
          <Avatar person={p} size={110} />
          <T size={24} bold>{p.name}</T>
          <T size={12} bold color={p.busy ? brand.sun : brand.green}>{p.busy ? '● Şu An Meşgul' : '● Dokun & Ara'}</T>
        </Pressable>
      ))}
    </Row>
  );
}

// Akıllı bekleme modu: sesli not veya oyun
function Busy({ token, person, play, back }: { token: string; person: Contact; play: () => void; back: () => void }) {
  const recorder = useAudioRecorder(RecordingPresets.LOW_QUALITY);
  const [recording, setRecording] = useState(false);
  const [sent, setSent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function send() {
    clearTimeout(timer.current);
    let uri: string | null = null;
    try {
      await recorder.stop();
      setRecording(false);
      uri = recorder.uri ?? null;
      if (!uri) throw new Error('Ses kaydı bulunamadı');
      const audio = `data:audio/mp4;base64,${await new File(uri).base64()}`;
      await api('/voice-notes', { token, body: { contactId: person.id, audio } });
      setSent(true);
    } catch (e) {
      showError(e);
    } finally {
      if (uri) {
        try { new File(uri).delete(); } catch {}
      }
    }
  }
  async function start() {
    try {
      if (!(await AudioModule.requestRecordingPermissionsAsync()).granted) return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
      timer.current = setTimeout(send, 15_000);
    } catch (e) { showError(e); }
  }
  useEffect(() => () => {
    clearTimeout(timer.current);
    try { recorder.stop(); } catch {}
  }, []);

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
      <Card style={{ alignItems: 'center', borderColor: brand.sun, borderWidth: 2 }}>
        <T bold color={brand.sun}>⏳ {person.name} Şu An Kısa Bir İşle Meşgul</T>
        <T size={24} bold>Merak Etme! Sana Geri Dönecek 🦉</T>
        <Btn title={sent ? '❤️ Sesli notun gönderildi' : recording ? '⏹️ Bitir ve Gönder' : '🎙️ Sesli Not Bırak'} color={brand.coral} disabled={sent} onPress={recording ? send : start} />
        <Btn title="🧩 Zekâ Oyunu Oyna" color={brand.green} onPress={play} />
        <Btn title="🏠 Ana Ekran" outline onPress={back} />
      </Card>
    </ScrollView>
  );
}

const DOMAINS: [Domain, string][] = [['attention', '👀 Dikkat'], ['memory', '🧠 Hafıza'], ['logic', '🧩 Mantık'], ['language', '🗣️ Dil']];

function Games({ token, state, onChange }: { token: string; state: State; onChange: () => void }) {
  const [domain, setDomain] = useState<Domain>('attention');
  const [q, setQ] = useState<Question | null>(null);
  const [preview, setPreview] = useState(false);
  const [feedback, setFeedback] = useState('2 doğru üst üste zorluğu artırır, 1 yanlış azaltır.');
  const [picked, setPicked] = useState<{ choice: number; answer: number } | null>(null);
  const shownAt = useRef(0);
  const request = useRef(0);
  const previewTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  async function next(d: Domain) {
    const id = ++request.current;
    clearTimeout(previewTimer.current);
    setQ(null);
    setPicked(null);
    try {
      const question = await api<Question>('/games/question', { token, body: { domain: d } });
      if (id !== request.current) return; // alan değiştiyse eski soruyu yok say
      setQ(question);
      setPreview(!!question.preview);
      shownAt.current = Date.now();
      if (question.preview) previewTimer.current = setTimeout(() => { setPreview(false); shownAt.current = Date.now(); }, question.previewMs);
      if (question.speak) Speech.speak(question.speak, { language: 'tr-TR' }); // okuma bilmeyenler için
    } catch (e) { showError(e); }
  }
  useEffect(() => {
    next(domain);
    return () => { request.current++; clearTimeout(previewTimer.current); Speech.stop(); };
  }, [domain]);

  async function answer(choice: number) {
    if (picked) return;
    setPicked({ choice, answer: -1 });
    try {
      const r = await api('/games/answer', { token, body: { domain, choice, reactionMs: Date.now() - shownAt.current } });
      setPicked({ choice, answer: r.answer });
      setFeedback(r.bonus ? `🎉 Tebrikler! +${r.bonus} Dakika Ekstra Süre Kazandın!` : r.correct ? '🌟 Doğru bildin!' : 'Tekrar dene! 💪');
      onChange();
      const id = request.current;
      setTimeout(() => id === request.current && next(domain), 900);
    } catch (e) { showError(e); next(domain); }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Row>{DOMAINS.map(([d, label]) => <Btn key={d} title={label} color={brand.grape} outline={domain !== d} onPress={() => setDomain(d)} />)}</Row>
      <Card style={{ alignItems: 'center' }}>
        <T bold color={brand.green}>Ödüle: {state.streak} / 3 görev</T>
        <View style={{ width: '100%' }}><Bar value={(state.streak / 3) * 100} color={brand.sun} /></View>
        {!q ? <T>…</T> : (
          <>
            <T bold color={brand.sun}>Seviye {q.level} / 5</T>
            <T size={24} bold>{q.title}</T>
            {preview ? (
              <T size={44}>{q.preview!.join(' ')}</T>
            ) : (
              <>
                <T size={16} style={{ textAlign: 'center' }}>{q.sub}</T>
                {q.speak && <Btn title="🔊 Dinle" outline onPress={() => Speech.speak(q.speak!, { language: 'tr-TR' })} />}
                <Row style={{ justifyContent: 'center' }}>
                  {q.options.map((o, i) => (
                    <Btn key={i} outline={picked?.choice !== i && picked?.answer !== i} color={picked?.answer === i ? brand.green : brand.coral} title={o} onPress={() => answer(i)} style={{ minWidth: 72, minHeight: 72, justifyContent: 'center' }} />
                  ))}
                </Row>
              </>
            )}
          </>
        )}
        <T muted>{feedback}</T>
      </Card>
    </ScrollView>
  );
}
