import { useCallback, useEffect, useState } from 'react';
import { CoPlayPacket } from '../../hooks/useWebRTCCall';

const DECK_SYMBOLS = ['🦁', '🦁', '🚀', '🚀', '🌈', '🌈', '🐬', '🐬'];

export function SharedMemoryCards(props: {
  incomingPacket: CoPlayPacket | null;
  onSendPacket: (packet: CoPlayPacket) => void;
}) {
  const { incomingPacket, onSendPacket } = props;
  const [openIndices, setOpenIndices] = useState<number[]>([]);
  const [matchedIndices, setMatchedIndices] = useState<number[]>([]);

  const applyFlip = useCallback(
    (index: number) => {
      setOpenIndices((prev) => {
        if (prev.includes(index) || matchedIndices.includes(index) || prev.length >= 2) {
          return prev;
        }
        const next = [...prev, index];
        if (next.length === 2) {
          const [first, second] = next;
          if (DECK_SYMBOLS[first] === DECK_SYMBOLS[second]) {
            setMatchedIndices((m) => [...m, first, second]);
            return [];
          }
          setTimeout(() => setOpenIndices([]), 650);
        }
        return next;
      });
    },
    [matchedIndices]
  );

  const resetBoard = useCallback(
    (emitRemote: boolean) => {
      setOpenIndices([]);
      setMatchedIndices([]);
      if (emitRemote) {
        onSendPacket({ kind: 'MEMORY_RESET' });
      }
    },
    [onSendPacket]
  );

  useEffect(() => {
    if (!incomingPacket) return;
    if (incomingPacket.kind === 'MEMORY_RESET') {
      resetBoard(false);
    } else if (
      incomingPacket.kind === 'MEMORY_FLIP' &&
      typeof incomingPacket.payload?.index === 'number'
    ) {
      applyFlip(incomingPacket.payload.index);
    }
  }, [applyFlip, incomingPacket, resetBoard]);

  return (
    <div className="rounded-2xl bg-white p-4 shadow-md border border-indigo-100" data-testid="shared-memory-cards">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-base font-bold text-indigo-900">
          Ortak Hafıza Kartları ({matchedIndices.length / 2} / {DECK_SYMBOLS.length / 2})
        </span>
        <button
          type="button"
          onClick={() => resetBoard(true)}
          className="min-h-[48px] rounded-xl bg-indigo-100 px-4 font-semibold text-indigo-900 hover:bg-indigo-200"
        >
          Yeniden Başlat
        </button>
      </div>
      <div className="grid grid-cols-4 gap-3">
        {DECK_SYMBOLS.map((symbol, idx) => {
          const revealed = openIndices.includes(idx) || matchedIndices.includes(idx);
          return (
            <button
              key={idx}
              type="button"
              onClick={() => {
                applyFlip(idx);
                onSendPacket({ kind: 'MEMORY_FLIP', payload: { index: idx } });
              }}
              className={`min-h-[72px] min-w-[68px] rounded-2xl text-3xl font-bold shadow transition ${
                revealed
                  ? 'bg-emerald-100 text-slate-900 border-2 border-emerald-400'
                  : 'bg-indigo-600 text-white hover:bg-indigo-500'
              }`}
            >
              {revealed ? symbol : '❓'}
            </button>
          );
        })}
      </div>
    </div>
  );
}
