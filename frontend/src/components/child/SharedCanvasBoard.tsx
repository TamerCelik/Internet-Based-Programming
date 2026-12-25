import { useCallback, useEffect, useRef, useState } from 'react';
import { CoPlayPacket } from '../../hooks/useWebRTCCall';

interface DrawStroke {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  color: string;
}

const PALETTE = ['#ef4444', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6'];

export function SharedCanvasBoard(props: {
  incomingPacket: CoPlayPacket | null;
  onSendPacket: (packet: CoPlayPacket) => void;
}) {
  const { incomingPacket, onSendPacket } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });
  const [color, setColor] = useState(PALETTE[0]);

  const paintSegment = useCallback((stroke: DrawStroke) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(stroke.x0, stroke.y0);
    ctx.lineTo(stroke.x1, stroke.y1);
    ctx.stroke();
  }, []);

  const clearBoard = useCallback((emitRemote: boolean) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    if (emitRemote) {
      onSendPacket({ kind: 'CLEAR_CANVAS' });
    }
  }, [onSendPacket]);

  useEffect(() => {
    if (!incomingPacket) return;
    if (incomingPacket.kind === 'CLEAR_CANVAS') {
      clearBoard(false);
    } else if (incomingPacket.kind === 'DRAW' && incomingPacket.payload) {
      paintSegment(incomingPacket.payload as unknown as DrawStroke);
    }
  }, [clearBoard, incomingPacket, paintSegment]);

  const getCoords = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = ev.currentTarget.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / rect.width) * ev.currentTarget.width,
      y: ((ev.clientY - rect.top) / rect.height) * ev.currentTarget.height,
    };
  };

  return (
    <div className="rounded-2xl bg-white p-4 shadow-md border border-teal-100" data-testid="shared-canvas-board">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-bold text-teal-900">Ortak Çizim Tahtası (P2P DataChannel)</span>
        <div className="flex items-center gap-2">
          {PALETTE.map((hex) => (
            <button
              key={hex}
              type="button"
              aria-label={`Renk ${hex}`}
              onClick={() => setColor(hex)}
              style={{ backgroundColor: hex }}
              className={`min-h-[48px] min-w-[48px] rounded-full border-4 transition ${
                color === hex ? 'border-slate-900 scale-110' : 'border-white shadow'
              }`}
            />
          ))}
          <button
            type="button"
            onClick={() => clearBoard(true)}
            className="min-h-[48px] rounded-xl bg-slate-200 px-4 font-semibold text-slate-800 hover:bg-slate-300"
          >
            Temizle
          </button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={560}
        height={260}
        onPointerDown={(ev) => {
          const pt = getCoords(ev);
          drawingRef.current = { active: true, x: pt.x, y: pt.y };
        }}
        onPointerMove={(ev) => {
          if (!drawingRef.current.active) return;
          const pt = getCoords(ev);
          const stroke: DrawStroke = {
            x0: drawingRef.current.x,
            y0: drawingRef.current.y,
            x1: pt.x,
            y1: pt.y,
            color,
          };
          drawingRef.current = { active: true, x: pt.x, y: pt.y };
          paintSegment(stroke);
          onSendPacket({ kind: 'DRAW', payload: stroke as unknown as Record<string, unknown> });
        }}
        onPointerUp={() => {
          drawingRef.current.active = false;
        }}
        onPointerLeave={() => {
          drawingRef.current.active = false;
        }}
        className="w-full touch-none rounded-xl border-2 border-dashed border-teal-300 bg-amber-50/40"
      />
    </div>
  );
}
