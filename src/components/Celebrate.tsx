import { create } from 'zustand';
import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { haptic } from '../lib/haptics';

/**
 * Célébrations (confettis + message), déclenchables de n'importe où :
 * record battu, séance terminée, quota de protéines, eau, créatine, série de jours…
 * - 'big'   : explosion de ~90 confettis depuis le message, puis retombée en flottant.
 * - 'small' : petite gerbe discrète (actions quotidiennes comme la créatine).
 */
type Size = 'big' | 'small';

interface CelebrateState {
  event: { id: number; title: string; emoji: string; size: Size } | null;
  fire(title: string, emoji?: string, size?: Size): void;
  clear(): void;
}

let seq = 1;
export const useCelebrate = create<CelebrateState>((set) => ({
  event: null,
  fire: (title, emoji = '🎉', size = 'big') => {
    if (size === 'big') haptic.success();
    else haptic.medium();
    set({ event: { id: seq++, title, emoji, size } });
  },
  clear: () => set({ event: null }),
}));

export const celebrate = (title: string, emoji?: string, size?: Size) => useCelebrate.getState().fire(title, emoji, size);

const COLORS = ['#34d399', '#a78bfa', '#fbbf24', '#f472b6', '#38bdf8', '#fb7185', '#2dd4bf', '#ffffff'];

function Confetti({ seed, size }: { seed: number; size: Size }) {
  const pieces = useMemo(() => {
    let x = seed * 7919 + 104729;
    const rnd = () => {
      x = (x * 9301 + 49297) % 233280;
      return x / 233280;
    };
    const n = size === 'big' ? 90 : 26;
    const power = size === 'big' ? 1 : 0.55;
    return Array.from({ length: n }, (_, i) => {
      const a = rnd() * Math.PI * 2;
      const v = (110 + rnd() * 210) * power;
      const x1 = Math.cos(a) * v;
      const y1 = Math.sin(a) * v * 0.8 - 90 * power; // léger biais vers le haut
      return {
        x1,
        y1,
        x2: x1 * 1.35 + (rnd() - 0.5) * 60,
        y2: y1 + (260 + rnd() * 320) * power, // retombée
        rot: (rnd() - 0.5) * 1080,
        delay: rnd() * 120,
        dur: 1700 + rnd() * 900,
        w: 5 + rnd() * 5,
        h: 7 + rnd() * 9,
        color: COLORS[i % COLORS.length],
        shape: rnd(),
      };
    });
  }, [seed, size]);
  return (
    <>
      {pieces.map((p, i) => (
        <span
          key={i}
          className="animate-confetti absolute"
          style={{
            left: '50%',
            top: '50%',
            width: p.w,
            height: p.shape > 0.66 ? p.w : p.h,
            marginLeft: -p.w / 2,
            borderRadius: p.shape > 0.66 ? 999 : p.shape > 0.33 ? 2 : '50% 0',
            background: p.color,
            animationDelay: `${p.delay}ms`,
            ['--dur' as string]: `${p.dur}ms`,
            ['--x1' as string]: `${p.x1}px`,
            ['--y1' as string]: `${p.y1}px`,
            ['--x2' as string]: `${p.x2}px`,
            ['--y2' as string]: `${p.y2}px`,
            ['--rot' as string]: `${p.rot}deg`,
          }}
        />
      ))}
    </>
  );
}

export function CelebrateHost() {
  const { event, clear } = useCelebrate();
  useEffect(() => {
    if (!event) return;
    const t = setTimeout(clear, event.size === 'big' ? 2600 : 1800);
    return () => clearTimeout(t);
  }, [event, clear]);
  if (!event) return null;
  const big = event.size === 'big';
  return createPortal(
    <div key={event.id} className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      <div className="absolute inset-x-0 flex justify-center px-6" style={{ top: 'calc(var(--sat) + 72px)' }}>
        <div className="relative">
          <div className="absolute inset-0">
            <Confetti seed={event.id} size={event.size} />
          </div>
          <div
            className={`animate-celebrate relative flex items-center gap-3 rounded-3xl border border-line-strong bg-surface-2/95 shadow-2xl shadow-black backdrop-blur ${
              big ? 'px-5 py-4' : 'px-4 py-3'
            }`}
            style={{ animationDuration: big ? '2600ms' : '1800ms' }}
          >
            <span className={big ? 'text-3xl' : 'text-2xl'}>{event.emoji}</span>
            <span className={big ? 'text-[17px] font-bold' : 'text-[15px] font-semibold'}>{event.title}</span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
