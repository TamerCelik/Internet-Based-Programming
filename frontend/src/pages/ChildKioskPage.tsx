import { useEffect, useState } from 'react';
import { contactsApi } from '../api/platformApi';
import { ApprovedContact, ChildProfile } from '../api/types';
import { CoPlayPacket, useWebRTCCall } from '../hooks/useWebRTCCall';
import { useScreenTimeGuard } from '../hooks/useScreenTimeGuard';
import { KioskPinExitModal } from '../components/child/KioskPinExitModal';
import { PositiveTransitionCard } from '../components/child/PositiveTransitionCard';
import { SharedCanvasBoard } from '../components/child/SharedCanvasBoard';
import { SharedMemoryCards } from '../components/child/SharedMemoryCards';
import { SharedStoryBook } from '../components/child/SharedStoryBook';
import { SmartWaitActivity } from '../components/child/SmartWaitActivity';
import { useThemePreference } from '../hooks/useThemePreference';
import { playTapTone } from '../utils/soundEffects';
import { AdaptiveGamesView } from './AdaptiveGamesView';

export function ChildKioskPage(props: {
  deviceToken: string;
  child: ChildProfile;
  parentToken: string | null;
  onExitKiosk: () => void;
}) {
  const { deviceToken, child, parentToken, onExitKiosk } = props;
  const [contacts, setContacts] = useState<ApprovedContact[]>(child.approvedContacts ?? []);
  const [activeTab, setActiveTab] = useState<'CALL' | 'GAMES'>('CALL');
  const [coPlayTool, setCoPlayTool] = useState<'CANVAS' | 'MEMORY' | 'STORY'>('CANVAS');
  const { theme, toggleTheme } = useThemePreference();
  const [incomingCoPlay, setIncomingCoPlay] = useState<CoPlayPacket | null>(null);
  const [showPinExit, setShowPinExit] = useState(false);
  const [difficulty, setDifficulty] = useState(child.currentDifficultyLevel);

  const call = useWebRTCCall({
    token: deviceToken,
    myRole: 'child',
    onCoPlayPacket: (pkt) => setIncomingCoPlay({ ...pkt }),
  });

  const screenTime = useScreenTimeGuard(deviceToken, child.id);

  useEffect(() => {
    contactsApi
      .listForChild(deviceToken)
      .then((res) => setContacts(res.contacts))
      .catch(() => {});
  }, [deviceToken]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  return (
    <div
      data-testid="child-kiosk-page"
      className={`min-h-screen p-4 sm:p-6 transition-colors ${
        theme === 'dark'
          ? 'bg-gradient-to-b from-slate-900 to-teal-950'
          : 'bg-gradient-to-b from-teal-50 to-amber-50'
      }`}
    >
      <header className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-3xl bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="text-4xl">🌟</span>
          <div>
            <h1 className="text-xl font-extrabold text-teal-950">Merhaba, {child.nickname}!</h1>
            <p className="text-sm font-semibold text-teal-700" data-testid="kiosk-remaining-time">
              Kalan Süre: {screenTime.status?.remainingMinutes ?? 45} dk • Seviye {difficulty}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="kiosk-theme-toggle"
            onClick={() => {
              playTapTone();
              toggleTheme();
            }}
            className="min-h-[64px] min-w-[64px] rounded-2xl bg-amber-100 px-4 font-bold text-amber-950 hover:bg-amber-200"
          >
            {theme === 'dark' ? '☀️ Gündüz' : '🌙 Gece'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="min-h-[64px] min-w-[64px] rounded-2xl bg-teal-100 px-4 font-bold text-teal-900 hover:bg-teal-200"
          >
            ⛶ Tam Ekran
          </button>
          <button
            type="button"
            data-testid="kiosk-exit-lock-btn"
            onClick={() => setShowPinExit(true)}
            className="min-h-[64px] min-w-[64px] rounded-2xl bg-slate-200 px-4 font-bold text-slate-800 hover:bg-slate-300"
          >
            🔒 Çıkış
          </button>
        </div>
      </header>

      <main className="mx-auto mt-6 max-w-4xl space-y-6">
        {screenTime.status?.needsPositiveTransition ? (
          <PositiveTransitionCard
            bonusError={screenTime.bonusError}
            onClaimBonus={screenTime.claimPositiveBonus}
          />
        ) : call.phase === 'SMART_WAIT' ? (
          <SmartWaitActivity onBackToKiosk={() => call.setPhase('IDLE')} />
        ) : call.phase === 'RINGING' || call.phase === 'CONNECTED' ? (
          <section data-testid="active-call-panel" className="space-y-4 rounded-3xl bg-slate-900 p-5 text-white shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-lg font-extrabold text-emerald-300">
                {call.phase === 'RINGING' ? '📞 Ebeveyn Aranıyor...' : '🟢 Güvenli Şifreli Görüşme Aktif'}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={call.toggleMic}
                  className="min-h-[64px] min-w-[64px] rounded-2xl bg-slate-700 px-4 font-bold"
                >
                  {call.micMuted ? '🔇 Ses Kapalı' : '🎤 Mikrofon'}
                </button>
                <button
                  type="button"
                  data-testid="end-call-btn"
                  onClick={call.endActiveCall}
                  className="min-h-[64px] min-w-[84px] rounded-2xl bg-rose-600 px-5 text-lg font-extrabold text-white hover:bg-rose-700"
                >
                  📴 Kapat
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <video
                ref={call.remoteVideoRef}
                autoPlay
                playsInline
                className="h-48 w-full rounded-2xl bg-slate-800 object-cover"
              />
              <video
                ref={call.localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-48 w-full rounded-2xl bg-slate-800 object-cover"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                data-testid="coplay-tab-canvas"
                onClick={() => setCoPlayTool('CANVAS')}
                className={`min-h-[64px] rounded-2xl font-extrabold ${
                  coPlayTool === 'CANVAS' ? 'bg-teal-500 text-slate-950' : 'bg-slate-800 text-white'
                }`}
              >
                🎨 Çizim
              </button>
              <button
                type="button"
                data-testid="coplay-tab-memory"
                onClick={() => setCoPlayTool('MEMORY')}
                className={`min-h-[64px] rounded-2xl font-extrabold ${
                  coPlayTool === 'MEMORY' ? 'bg-indigo-500 text-white' : 'bg-slate-800 text-white'
                }`}
              >
                🃏 Hafıza
              </button>
              <button
                type="button"
                data-testid="coplay-tab-story"
                onClick={() => setCoPlayTool('STORY')}
                className={`min-h-[64px] rounded-2xl font-extrabold ${
                  coPlayTool === 'STORY' ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-white'
                }`}
              >
                📖 Hikâye
              </button>
            </div>

            <div className="text-slate-900">
              {coPlayTool === 'CANVAS' ? (
                <SharedCanvasBoard
                  incomingPacket={incomingCoPlay}
                  onSendPacket={call.sendCoPlayPacket}
                />
              ) : coPlayTool === 'MEMORY' ? (
                <SharedMemoryCards
                  incomingPacket={incomingCoPlay}
                  onSendPacket={call.sendCoPlayPacket}
                />
              ) : (
                <SharedStoryBook
                  incomingPacket={incomingCoPlay}
                  onSendPacket={call.sendCoPlayPacket}
                />
              )}
            </div>
          </section>
        ) : (
          <>
            <nav className="grid grid-cols-2 gap-4">
              <button
                type="button"
                data-testid="kiosk-tab-call"
                onClick={() => setActiveTab('CALL')}
                className={`min-h-[76px] rounded-3xl text-xl font-extrabold shadow transition ${
                  activeTab === 'CALL'
                    ? 'bg-teal-700 text-white'
                    : 'bg-white text-teal-900 hover:bg-teal-50'
                }`}
              >
                📞 Tek Tıkla Ara
              </button>
              <button
                type="button"
                data-testid="kiosk-tab-games"
                onClick={() => setActiveTab('GAMES')}
                className={`min-h-[76px] rounded-3xl text-xl font-extrabold shadow transition ${
                  activeTab === 'GAMES'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-white text-amber-900 hover:bg-amber-50'
                }`}
              >
                🧩 Gelişim Oyunları
              </button>
            </nav>

            {activeTab === 'CALL' ? (
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {contacts.map((contact) => (
                  <button
                    key={contact.id}
                    type="button"
                    data-testid="kiosk-call-contact-btn"
                    onClick={() => call.initiateCallToParent(contact.targetParentId)}
                    className="min-h-[140px] min-w-[140px] rounded-3xl bg-white border-4 border-teal-300 p-6 shadow-md hover:border-teal-600 hover:bg-teal-50 active:scale-95 transition flex items-center gap-5 text-left"
                  >
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-teal-600 text-4xl text-white shadow">
                      💚
                    </div>
                    <div>
                      <div className="text-2xl font-extrabold text-slate-900">
                        {contact.displayName}
                      </div>
                      <div className="mt-1 text-base font-bold text-teal-700">
                        Dokun ve Hemen Görüntülü Ara
                      </div>
                    </div>
                  </button>
                ))}
              </section>
            ) : (
              <AdaptiveGamesView
                deviceToken={deviceToken}
                initialLevel={difficulty}
                onLevelChanged={setDifficulty}
              />
            )}
          </>
        )}
      </main>

      {showPinExit && (
        <KioskPinExitModal
          parentToken={parentToken}
          onClose={() => setShowPinExit(false)}
          onVerifiedExit={() => {
            setShowPinExit(false);
            onExitKiosk();
          }}
        />
      )}
    </div>
  );
}
