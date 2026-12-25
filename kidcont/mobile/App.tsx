import * as Linking from 'expo-linking';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { loadSession, saveSession, type Session } from './src/api';
import { Activation, Auth, Landing, type Route } from './src/screens/Entry';
import { Kid } from './src/screens/Kid';
import { Parent } from './src/screens/Parent';
import { dark, light, ThemeContext, type ThemeMode } from './src/ui';

export default function App() {
  const system = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const [route, setRoute] = useState<Route>('landing');
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [childExited, setChildExited] = useState(false);
  const [deepCall, setDeepCall] = useState<number | null>(null);

  useEffect(() => {
    loadSession().then(setSession, () => setSession(null));
    SecureStore.getItemAsync('theme').then((m) => m && setModeState(m as ThemeMode));
  }, []);
  // Ana ekran widget'ından gelen kidcont://call/<id> bağlantısı
  // Dinleyici: aynı kişiye art arda dokunulduğunda da tetiklenir
  useEffect(() => {
    const open = (url: string | null) => {
      const m = url?.match(/call\/(\d+)/);
      if (m) setDeepCall(Number(m[1]));
    };
    Linking.getInitialURL().then(open);
    const sub = Linking.addEventListener('url', (e) => open(e.url));
    return () => sub.remove();
  }, []);

  const setMode = (m: ThemeMode) => { setModeState(m); SecureStore.setItemAsync('theme', m); };
  const onSession = (s: Session | null) => {
    setSession(s);
    setChildExited(false);
    setRoute('landing');
    saveSession(s);
  };
  const go = (r: Route) => {
    if (r === 'kid-activation' && session?.kind === 'child') return setChildExited(false);
    setRoute(r);
  };

  const c = mode === 'dark' || (mode === 'system' && system === 'dark') ? dark : light;
  const back = () => setRoute('landing');

  let screen = null;
  if (session === undefined) screen = null;
  else if (session?.kind === 'child' && !childExited)
    screen = <Kid session={session} onSession={onSession} onExit={() => setChildExited(true)} deepCall={deepCall} clearDeepCall={() => setDeepCall(null)} />;
  else if (session && session.kind !== 'child') screen = <Parent session={session} onSession={onSession} />;
  else if (route === 'auth') screen = <Auth back={back} onSession={onSession} />;
  else if (route === 'kid-activation' || route === 'member-activation')
    screen = <Activation member={route === 'member-activation'} back={back} onSession={onSession} />;
  else screen = <Landing go={go} />;

  return (
    <ThemeContext.Provider value={{ c, mode, setMode }}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: c.app }}>
          <StatusBar style={c === dark ? 'light' : 'dark'} />
          {screen}
        </SafeAreaView>
      </SafeAreaProvider>
    </ThemeContext.Provider>
  );
}
