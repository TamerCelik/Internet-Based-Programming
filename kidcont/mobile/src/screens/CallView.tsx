import { useEffect, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { RTCView } from 'react-native-webrtc';
import type { BoardMessage, Call } from '../call';
import { brand, Btn, Card, Row, T } from '../ui';

type Stroke = { id: string; color: string; points: number[][] };
const STORIES = [
  { emoji: '☁️', title: 'Minik Bulutun Uzay Yolculuğu', body: 'Bir varmış bir yokmuş, gökyüzünde pamuk gibi yumuşak, meraklı mı meraklı Pofuduk adında bir bulut yaşarmış.' },
  { emoji: '🚀', title: 'Yıldızlarla Saklambaç', body: 'Pofuduk bir gün parlayan sarı yıldızlarla saklambaç oynamaya karar vermiş ve neşeyle gökyüzünde süzülmüş.' },
  { emoji: '🌈', title: 'Gökkuşağı Köprüsü', body: 'Oyunun sonunda güneş gülümsemiş ve yedi renkli kocaman bir gökkuşağı köprüsü açılmış!' },
];
const newDeck = () => ['🐱', '🐶', '🐠', '🦋', '🐢', '🐘'].flatMap((x) => [x, x]).sort(() => Math.random() - 0.5);

// host = çocuk cihazı: hafıza kartlarının tek doğru kaynağı
export function CallView({ call, title, host, onClose }: { call: Call; title: string; host: boolean; onClose: () => void }) {
  const [tab, setTab] = useState<'draw' | 'story' | 'memory'>('draw');
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState(brand.coral);
  const [page, setPage] = useState(0);
  const [deck, setDeck] = useState(() => ({ cards: newDeck(), open: [] as number[], done: [] as number[] }));
  const size = useRef({ w: 1, h: 1 });
  const colorRef = useRef(color);
  colorRef.current = color;
  const current = useRef<Stroke | null>(null);
  const callRef = useRef(call);
  callRef.current = call;
  const deckRef = useRef(deck);
  deckRef.current = deck;
  const flipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const upsert = (s: Stroke) => setStrokes((all) => [...all.filter((x) => x.id !== s.id), s]);
  const publishDeck = (d: typeof deck) => {
    clearTimeout(flipTimer.current);
    deckRef.current = d;
    setDeck(d);
    callRef.current.send({ t: 'deck', ...d });
  };
  const flip = (i: number) => {
    if (!host) return callRef.current.send({ t: 'flip', index: i });
    const d = deckRef.current;
    if (d.open.length >= 2 || d.open.includes(i) || d.done.includes(i)) return;
    const open = [...d.open, i];
    publishDeck({ ...d, open });
    if (open.length === 2) {
      const match = d.cards[open[0]] === d.cards[open[1]];
      flipTimer.current = setTimeout(
        () => publishDeck({ cards: d.cards, open: [], done: match ? [...d.done, ...open] : d.done }),
        800,
      );
    }
  };
  useEffect(() => () => clearTimeout(flipTimer.current), []);

  useEffect(() => {
    call.onBoard((m: BoardMessage) => {
      if (m.t === 'stroke') upsert(m);
      if (m.t === 'clear') setStrokes([]);
      if (m.t === 'story') setPage(m.page);
      if (m.t === 'deck') setDeck(m);
      if (m.t === 'flip' && host) flip(m.index);
    });
    return () => call.onBoard(() => {});
  });
  useEffect(() => {
    if (host && call.status === 'connected') {
      const id = setTimeout(() => callRef.current.send({ t: 'deck', ...deckRef.current }), 1000);
      return () => clearTimeout(id);
    }
  }, [call.status]);

  // Koordinatlar 0-1 aralığında gönderilir: farklı ekran boyutlarında aynı görünür
  const point = (e: any) => [e.nativeEvent.locationX / size.current.w, e.nativeEvent.locationY / size.current.h];
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        current.current = { id: `${host}-${Date.now()}`, color: colorRef.current, points: [point(e)] };
      },
      onPanResponderMove: (e) => {
        if (!current.current) return;
        current.current = { ...current.current, points: [...current.current.points, point(e)] };
        upsert(current.current);
      },
      onPanResponderRelease: () => {
        if (current.current) callRef.current.send({ t: 'stroke', ...current.current });
        current.current = null;
      },
    }),
  ).current;

  const turn = (dir: number) => {
    const next = (page + dir + STORIES.length) % STORIES.length;
    setPage(next);
    call.send({ t: 'story', page: next });
  };

  return (
    <ScrollView scrollEnabled={tab !== 'draw'} contentContainerStyle={{ padding: 12, gap: 12 }}>
      <Row style={{ flexWrap: 'nowrap' }}>
        {[call.remote, call.local].map((s, i) => (
          <View key={i} style={{ flex: 1, height: 180, borderRadius: 24, overflow: 'hidden', backgroundColor: i ? brand.blue : brand.grape, borderWidth: 4, borderColor: i ? brand.sun : brand.mint, alignItems: 'center', justifyContent: 'center' }}>
            {s ? <RTCView streamURL={s.toURL()} objectFit="cover" mirror={i === 1} style={{ width: '100%', height: '100%' }} /> : <Text style={{ fontSize: 56 }}>{i ? '🧒' : '🦉'}</Text>}
            <T size={11} bold color="#fff" style={{ position: 'absolute', bottom: 6 }}>{i ? 'Sen' : title}</T>
          </View>
        ))}
      </Row>
      <Row>
        <Btn title="🎨 Birlikte Çiz" outline={tab !== 'draw'} onPress={() => setTab('draw')} />
        <Btn title="📖 Hikâye" outline={tab !== 'story'} onPress={() => setTab('story')} />
        <Btn title="🃏 Hafıza Kartı" outline={tab !== 'memory'} onPress={() => setTab('memory')} />
        <Btn title={call.status === 'idle' ? '🏠 Kapat' : '📴 Aramayı Bitir'} color={brand.coral} onPress={onClose} />
      </Row>

      {tab === 'draw' && (
        <Card>
          <Row>
            {[brand.coral, brand.sky, brand.mint, brand.sun].map((x) => (
              <Pressable key={x} accessibilityLabel="Fırça rengi" onPress={() => setColor(x)} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: x, borderWidth: color === x ? 4 : 1, borderColor: '#fff' }} />
            ))}
            <Btn title="🗑️ Temizle" outline onPress={() => { setStrokes([]); call.send({ t: 'clear' }); }} />
          </Row>
          <View {...pan.panHandlers} onLayout={(e) => (size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} style={{ aspectRatio: 1, backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden' }}>
            <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 1000 1000">
              {strokes.map((s) => (
                <Polyline key={s.id} points={s.points.map((p) => `${p[0] * 1000},${p[1] * 1000}`).join(' ')} stroke={s.color} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              ))}
            </Svg>
          </View>
        </Card>
      )}

      {tab === 'story' && (
        <Card style={{ alignItems: 'center' }}>
          <Text style={{ fontSize: 72 }}>{STORIES[page].emoji}</Text>
          <T bold color={brand.sun}>Sayfa {page + 1} / {STORIES.length}</T>
          <T bold size={20}>{STORIES[page].title}</T>
          <T size={16}>{STORIES[page].body}</T>
          <Row>
            <Btn title="⬅️ Önceki" outline onPress={() => turn(-1)} />
            <Btn title="Sonraki ➡️" color={brand.sun} onPress={() => turn(1)} />
          </Row>
        </Card>
      )}

      {tab === 'memory' && (
        <Card>
          <Row style={{ justifyContent: 'center' }}>
            {deck.cards.map((card, i) => (
              <Pressable key={i} accessibilityLabel={`Kart ${i + 1}`} onPress={() => flip(i)} style={{ width: 72, height: 86, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: deck.done.includes(i) ? brand.mint + '40' : brand.sky + '30' }}>
                <Text style={{ fontSize: 36 }}>{deck.open.includes(i) || deck.done.includes(i) ? card : '❔'}</Text>
              </Pressable>
            ))}
          </Row>
          {host && <Btn title="🔄 Yeniden Dağıt" outline onPress={() => publishDeck({ cards: newDeck(), open: [], done: [] })} />}
        </Card>
      )}
    </ScrollView>
  );
}
