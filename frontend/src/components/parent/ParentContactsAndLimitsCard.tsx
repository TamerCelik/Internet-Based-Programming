import { useState } from 'react';
import { contactsApi, screenTimeApi } from '../../api/platformApi';
import { ApprovedContact } from '../../api/types';

export function ParentContactsAndLimitsCard(props: {
  token: string;
  selectedChildId: string | null;
  contacts: ApprovedContact[];
  dailyLimit: number;
  onDailyLimitChange: (val: number) => void;
  onRefreshDetails: (childId: string) => Promise<void>;
}) {
  const {
    token,
    selectedChildId,
    contacts,
    dailyLimit,
    onDailyLimitChange,
    onRefreshDetails,
  } = props;
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm space-y-4">
      <h2 className="text-lg font-extrabold text-slate-900">🛡️ Onaylı Kişiler & Süre Kuralı</h2>
      {selectedChildId ? (
        <>
          <div className="flex items-center gap-2">
            <label className="text-sm font-semibold text-slate-700">Günlük Süre (dk):</label>
            <input
              type="number"
              min={10}
              max={240}
              value={dailyLimit}
              onChange={(e) => onDailyLimitChange(Number(e.target.value))}
              data-testid="input-daily-limit"
              className="w-24 rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              data-testid="save-limit-btn"
              onClick={async () => {
                await screenTimeApi.updateLimit(token, selectedChildId, dailyLimit);
                setNotice('Günlük süre limiti güncellendi.');
                await onRefreshDetails(selectedChildId);
              }}
              className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-bold text-white"
            >
              Kaydet
            </button>
          </div>

          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              await contactsApi.addContact(token, {
                childId: selectedChildId,
                targetParentEmail: newContactEmail,
                displayName: newContactName,
              });
              setNewContactEmail('');
              setNewContactName('');
              await onRefreshDetails(selectedChildId);
            }}
            className="grid grid-cols-1 sm:grid-cols-3 gap-2"
          >
            <input
              type="email"
              required
              placeholder="Ebeveyn E-posta"
              value={newContactEmail}
              onChange={(e) => setNewContactEmail(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Kart Adı (örn: Baba)"
              value={newContactName}
              onChange={(e) => setNewContactName(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-xl bg-teal-700 px-3 py-2 text-xs font-bold text-white"
            >
              Onaylı Kişi Ekle
            </button>
          </form>

          <ul className="divide-y divide-slate-100 text-sm">
            {contacts.map((ct) => (
              <li key={ct.id} className="flex items-center justify-between py-2">
                <span className="font-semibold text-slate-800">💚 {ct.displayName}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await contactsApi.removeContact(token, ct.id);
                    await onRefreshDetails(selectedChildId);
                  }}
                  className="text-xs font-bold text-rose-600"
                >
                  Kaldır
                </button>
              </li>
            ))}
          </ul>
          {notice && <p className="text-xs font-semibold text-emerald-700">{notice}</p>}
        </>
      ) : (
        <p className="text-sm text-slate-500">Önce bir çocuk profili oluşturun.</p>
      )}
    </section>
  );
}
