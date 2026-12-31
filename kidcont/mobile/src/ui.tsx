import { createContext, useContext, type ReactNode } from 'react';
import { Alert, Image, Pressable, Text, TextInput, View, type StyleProp, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import type { Contact } from './api';

export const brand = { sky: '#3B82F6', blue: '#2563EB', mint: '#10B981', green: '#059669', sun: '#F59E0B', coral: '#EF4444', grape: '#8B5CF6' };
export const light = { app: '#F0F6FC', surface: '#FFFFFF', card: '#F8FAFC', kid: '#FFFDF7', text: '#0F172A', muted: '#475569', border: '#E2E8F0' };
export const dark = { app: '#090D16', surface: '#111827', card: '#1E293B', kid: '#0F172A', text: '#F8FAFC', muted: '#94A3B8', border: '#334155' };
export type ThemeMode = 'system' | 'light' | 'dark';
export const ThemeContext = createContext({ c: light, mode: 'system' as ThemeMode, setMode: (_: ThemeMode) => {} });
export const useTheme = () => useContext(ThemeContext);

export const showError = (e: unknown) => Alert.alert('KidCont', e instanceof Error ? e.message : String(e));

export function T({ children, size = 14, bold, muted, color, style }: { children: ReactNode; size?: number; bold?: boolean; muted?: boolean; color?: string; style?: StyleProp<TextStyle> }) {
  const { c } = useTheme();
  return <Text style={[{ fontSize: size, fontWeight: bold ? '800' : '500', color: color ?? (muted ? c.muted : c.text) }, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderColor: c.border, borderWidth: 1, borderRadius: 24, padding: 18, gap: 10 }, style]}>{children}</View>;
}

export function Btn({ title, onPress, color = brand.blue, outline, disabled, style }: { title: string; onPress: () => void; color?: string; outline?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        { backgroundColor: outline ? c.card : color, borderColor: outline ? c.border : color, borderWidth: 1, borderRadius: 16, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center', opacity: disabled ? 0.5 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] },
        style,
      ]}>
      <T bold color={outline ? c.text : '#fff'}>{title}</T>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <T size={11} bold muted>{label.toLocaleUpperCase('tr-TR')}</T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...props}
        style={{ backgroundColor: c.card, borderColor: c.border, borderWidth: 1, borderRadius: 12, padding: 12, color: c.text, fontWeight: '600' }}
      />
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }, style]}>{children}</View>;
}

export function Avatar({ person, size = 56 }: { person: Pick<Contact, 'avatar' | 'photo' | 'name'>; size?: number }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (person.photo) return <Image source={{ uri: person.photo }} accessibilityLabel={person.name} style={[box, { borderWidth: 3, borderColor: brand.sky }]} />;
  return (
    <View style={[box, { backgroundColor: brand.sky + '26', alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ fontSize: size * 0.5 }}>{person.avatar}</Text>
    </View>
  );
}

export function Bar({ value, color }: { value: number; color: string }) {
  const { c } = useTheme();
  return (
    <View style={{ height: 10, borderRadius: 99, backgroundColor: c.border, overflow: 'hidden' }}>
      <View style={{ height: 10, width: `${Math.max(0, Math.min(100, value))}%`, backgroundColor: color }} />
    </View>
  );
}
