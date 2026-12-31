import { requireOptionalNativeModule } from 'expo';

// iOS'ta modül yoktur: kilit için Kılavuzlu Erişim (Guided Access) kullanılır
const native = requireOptionalNativeModule('KidcontKiosk');

export const startKiosk = () => native?.startKiosk();
export const stopKiosk = () => native?.stopKiosk();
export const updateWidget = (contacts: { id: number; name: string; avatar: string }[]) =>
  native?.updateWidget(JSON.stringify(contacts.map(({ id, name, avatar }) => ({ id, name, avatar }))));
