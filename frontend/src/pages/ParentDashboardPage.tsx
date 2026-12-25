import { useCallback, useEffect, useState } from 'react';
import { analyticsApi, contactsApi, pairingApi } from '../api/platformApi';
import {
  AnalyticsResponse,
  ApprovedContact,
  ChildProfile,
  ParentProfile,
} from '../api/types';
import { CoPlayPacket, useWebRTCCall } from '../hooks/useWebRTCCall';
import { SharedCanvasBoard } from '../components/child/SharedCanvasBoard';
import { ParentAnalyticsCard } from '../components/parent/ParentAnalyticsCard';
import { ParentContactsAndLimitsCard } from '../components/parent/ParentContactsAndLimitsCard';

export function ParentDashboardPage(props: {
  token: string;
  parent: ParentProfile;
  onLaunchChildKioskPreview: (deviceToken: string, child: ChildProfile) => void;
  onLogout: () => void;
}) {
  const { token, parent, onLaunchChildKioskPreview, onLogout } = props;
  const [children, setChildren] = useState<ChildProfile[]>([]);
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null);
  const [nickname, setNickname] = useState('');
  const [ageGroup, setAgeGroup] = useState<'3-5' | '6-8' | '9-11'>('6-8');
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [contacts, setContacts] = useState<ApprovedContact[]>([]);
  const [dailyLimit, setDailyLimit] = useState(45);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [incomingCoPlay, setIncomingCoPlay] = useState<CoPlayPacket | null>(null);

  const call = useWebRTCCall({
    token,
    myRole: 'parent',
    onCoPlayPacket: (pkt) => setIncomingCoPlay({ ...pkt }),
  });

  const loadChildren = useCallback(async () => {
    const res = await pairingApi.listChildren(token);
    setChildren(res.children);
    if (res.children.length > 0 && !selectedChildId) {
      setSelectedChildId(res.children[0].id);
    }
  }, [selectedChildId, token]);

  const loadChildDetails = useCallback(
    async (childId: string) => {
      const [contactRes, analyticsRes] = await Promise.all([
        contactsApi.listForParent(token, childId),
        analyticsApi.getChildAnalytics(token, childId),
      ]);
      setContacts(contactRes.contacts);
      setAnalytics(analyticsRes);
      if (analyticsRes.screenTime) {
        setDailyLimit(analyticsRes.screenTime.dailyLimitMinutes);
      }
    },
    [token]
  );

  useEffect(() => {
    void loadChildren();
  }, [loadChildren]);

  useEffect(() => {
    if (selectedChildId) {
      void loadChildDetails(selectedChildId);
    }
  }, [loadChildDetails, selectedChildId]);

  const handleCreateChild = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!nickname.trim()) return;
    const res = await pairingApi.createChild(token, {
      nickname: nickname.trim(),
      ageGroup,
      dailyLimitMinutes: 45,
    });
    setNickname('');
    setChildren((prev) => [res.child, ...prev]);
    setSelectedChildId(res.child.id);
  };

  const handleGenerateCode = async () => {
    if (!selectedChildId) return;
    const res = await pairingApi.generateCode(token, selectedChildId);
    setGeneratedCode(res.code);
  };

  const handleDirectKioskPair = async () => {
    if (!generatedCode) return;
    const claimed = await pairingApi.claimCode(generatedCode);
    onLaunchChildKioskPreview(claimed.deviceToken, claimed.child);
  };

  return (
    <div data-testid="parent-dashboard" className="min-h-screen bg-slate-100 p-4 sm:p-6">
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">
            Ebeveyn Kontrol ve Analitik Paneli — {parent.displayName}
          </h1>
          <p className="text-xs text-slate-500">{parent.email} • KVKK Veri Minimizasyonu Aktif</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-testid="toggle-parent-busy"
            onClick={() => call.toggleParentBusy(!call.isBusy)}
            className={`min-h-[48px] rounded-2xl px-4 text-sm font-extrabold transition ${
              call.isBusy
                ? 'bg-amber-500 text-slate-950'
                : 'bg-emerald-100 text-emerald-900 hover:bg-emerald-200'
            }`}
          >
            {call.isBusy ? '⏳ Meşgul Modu Açık (Akıllı Bekleme)' : '🟢 Aramaya Müsait'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[48px] rounded-2xl bg-slate-200 px-4 text-sm font-bold text-slate-700"
          >
            Çıkış
          </button>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-5xl space-y-6">
        {call.phase === 'INCOMING' && (
          <div
            data-testid="incoming-call-banner"
            className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-emerald-700 p-5 text-white shadow-lg"
          >
            <span className="text-lg font-extrabold">📞 Çocuğunuz Tek Tıkla Görüntülü Arıyor!</span>
            <div className="flex gap-3">
              <button
                type="button"
                data-testid="accept-call-btn"
                onClick={call.acceptIncomingCall}
                className="min-h-[56px] rounded-2xl bg-white px-5 font-extrabold text-emerald-900"
              >
                Kabul Et
              </button>
              <button
                type="button"
                data-testid="reject-call-btn"
                onClick={call.rejectIncomingCall}
                className="min-h-[56px] rounded-2xl bg-amber-400 px-5 font-extrabold text-slate-950"
              >
                Meşgulüm (Akıllı Bekleme)
              </button>
            </div>
          </div>
        )}

        {call.phase === 'CONNECTED' && (
          <section className="space-y-4 rounded-3xl bg-slate-900 p-5 text-white shadow-xl">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-emerald-300">🟢 Çocuk ile P2P Görüşme Aktif</span>
              <button
                type="button"
                onClick={call.endActiveCall}
                className="min-h-[48px] rounded-2xl bg-rose-600 px-5 font-bold"
              >
                Görüşmeyi Bitir
              </button>
            </div>
            <div className="text-slate-900">
              <SharedCanvasBoard
                incomingPacket={incomingCoPlay}
                onSendPacket={call.sendCoPlayPacket}
              />
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="rounded-3xl bg-white p-6 shadow-sm space-y-4">
            <h2 className="text-lg font-extrabold text-slate-900">👧 Çocuk Profilleri & Cihaz Eşleştirme</h2>
            <form onSubmit={handleCreateChild} className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Çocuk Takma Adı (örn: Efe)"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                data-testid="input-child-nickname"
                className="flex-1 rounded-2xl border border-slate-300 px-3 py-2.5 text-sm"
              />
              <select
                value={ageGroup}
                onChange={(e) => setAgeGroup(e.target.value as '3-5' | '6-8' | '9-11')}
                className="rounded-2xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="3-5">3-5 Yaş</option>
                <option value="6-8">6-8 Yaş</option>
                <option value="9-11">9-11 Yaş</option>
              </select>
              <button
                type="submit"
                data-testid="create-child-btn"
                className="min-h-[44px] rounded-2xl bg-teal-700 px-4 text-sm font-bold text-white"
              >
                + Ekle
              </button>
            </form>

            <div className="flex flex-wrap gap-2">
              {children.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setGeneratedCode(null);
                    setSelectedChildId(c.id);
                  }}
                  className={`rounded-2xl px-4 py-2 text-sm font-bold ${
                    selectedChildId === c.id
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {c.nickname} ({c.ageGroup})
                </button>
              ))}
            </div>

            {selectedChildId && (
              <div className="rounded-2xl bg-teal-50 p-4 space-y-3">
                <button
                  type="button"
                  data-testid="generate-pairing-code-btn"
                  onClick={handleGenerateCode}
                  className="min-h-[48px] w-full rounded-2xl bg-teal-800 px-4 text-sm font-extrabold text-white"
                >
                  🔑 6 Haneli Tek Kullanımlık Eşleştirme Kodu Üret
                </button>
                {generatedCode && (
                  <div className="text-center space-y-2">
                    <div
                      data-testid="generated-pairing-code"
                      className="text-3xl font-extrabold tracking-[0.35em] text-teal-950"
                    >
                      {generatedCode}
                    </div>
                    <button
                      type="button"
                      data-testid="launch-kiosk-with-code-btn"
                      onClick={handleDirectKioskPair}
                      className="text-xs font-extrabold text-teal-700 underline"
                    >
                      Bu Cihazda Çocuk Kiosk Modunu Eşleştirip Aç →
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          <ParentContactsAndLimitsCard
            token={token}
            selectedChildId={selectedChildId}
            contacts={contacts}
            dailyLimit={dailyLimit}
            onDailyLimitChange={setDailyLimit}
            onRefreshDetails={loadChildDetails}
          />
        </div>

        {selectedChildId && <ParentAnalyticsCard analytics={analytics} />}
      </main>
    </div>
  );
}
