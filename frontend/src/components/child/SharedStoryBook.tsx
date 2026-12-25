import { useEffect, useState } from 'react';
import { CoPlayPacket } from '../../hooks/useWebRTCCall';
import { playTapTone } from '../../utils/soundEffects';

interface StoryPage {
  title: string;
  illustration: string;
  text: string;
}

const STORY_PAGES: StoryPage[] = [
  {
    title: '1. Meraklı Yıldız Bulutu',
    illustration: '☁️⭐',
    text: 'Bir varmış bir yokmuş, gökyüzünde en parlak yıldızı arayan minik bir bulut yaşarmış.',
  },
  {
    title: '2. Ormandaki Arkadaşlar',
    illustration: '🦊🦉🌲',
    text: 'Minik bulut aşağı inmiş; bilge baykuş ve neşeli tilki ona gökkuşağı yolunu göstermiş.',
  },
  {
    title: '3. Parlayan Gökkuşağı',
    illustration: '🌈✨🎉',
    text: 'Birlikte renkleri saymışlar ve gökyüzünde kocaman bir gökkuşağı ortaya çıkmış!',
  },
];

export function SharedStoryBook(props: {
  incomingPacket: CoPlayPacket | null;
  onSendPacket: (packet: CoPlayPacket) => void;
}) {
  const { incomingPacket, onSendPacket } = props;
  const [pageIdx, setPageIdx] = useState(0);

  useEffect(() => {
    if (
      incomingPacket?.kind === 'STORY_PAGE' &&
      typeof incomingPacket.payload?.pageIndex === 'number'
    ) {
      const clamped = Math.max(0, Math.min(STORY_PAGES.length - 1, incomingPacket.payload.pageIndex));
      setPageIdx(clamped);
    }
  }, [incomingPacket]);

  const changePage = (delta: number) => {
    const nextIdx = Math.max(0, Math.min(STORY_PAGES.length - 1, pageIdx + delta));
    if (nextIdx === pageIdx) return;
    playTapTone();
    setPageIdx(nextIdx);
    onSendPacket({ kind: 'STORY_PAGE', payload: { pageIndex: nextIdx } });
  };

  const current = STORY_PAGES[pageIdx];

  return (
    <div
      data-testid="shared-story-book"
      className="rounded-2xl bg-amber-50 p-5 shadow-md border-2 border-amber-200 text-center"
    >
      <div className="flex items-center justify-between text-xs font-extrabold text-amber-900">
        <span>📖 Ortak Hikâye Kitabı (P2P Senkron)</span>
        <span data-testid="story-page-indicator">
          Sayfa {pageIdx + 1} / {STORY_PAGES.length}
        </span>
      </div>

      <div className="my-4 text-5xl">{current.illustration}</div>
      <h3 className="text-xl font-extrabold text-slate-900">{current.title}</h3>
      <p className="mt-2 text-base font-medium text-slate-700">{current.text}</p>

      <div className="mt-5 grid grid-cols-2 gap-3">
        <button
          type="button"
          data-testid="story-prev-btn"
          disabled={pageIdx === 0}
          onClick={() => changePage(-1)}
          className="min-h-[64px] rounded-2xl bg-white border-2 border-amber-300 font-extrabold text-amber-950 disabled:opacity-40"
        >
          ⬅️ Önceki Sayfa
        </button>
        <button
          type="button"
          data-testid="story-next-btn"
          disabled={pageIdx === STORY_PAGES.length - 1}
          onClick={() => changePage(1)}
          className="min-h-[64px] rounded-2xl bg-amber-500 font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-40"
        >
          Sonraki Sayfa ➡️
        </button>
      </div>
    </div>
  );
}
