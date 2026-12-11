import { useEffect, useState } from 'react';
import { Timer, X } from 'lucide-react';
import { useRest } from '../store/rest';
import { useApp } from '../store/app';
import { haptic } from '../lib/haptics';
import { cancelRestEnd } from '../lib/notifications';

const mmss = (s: number) => {
  const v = Math.max(0, Math.ceil(s));
  return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
};

/** Surveille la fin du repos où que l'on soit dans l'app : vibration + message. */
export function RestTimerHost() {
  const endAt = useRest((s) => s.endAt);
  const stop = useRest((s) => s.stop);
  const toast = useApp((s) => s.toast);
  useEffect(() => {
    if (!endAt) return;
    const ms = endAt - Date.now();
    const t = setTimeout(() => {
      // L'app est au premier plan : on vibre et on retire la notification programmée
      // (si le minuteur se déclenche en retard, l'app était en arrière-plan : la notification a déjà alerté)
      const late = Date.now() - endAt > 3000;
      if (document.visibilityState === 'visible' && !late) {
        haptic.alarm();
        void cancelRestEnd();
        toast('Repos terminé : série suivante 💪', { tone: 'success' });
      }
      useRest.setState({ endAt: null });
    }, Math.max(0, ms));
    return () => clearTimeout(t);
  }, [endAt, stop, toast]);
  return null;
}

/** Barre de chrono affichée dans l'écran de séance. */
export function RestTimerBar() {
  const { endAt, total, label, adjust, stop } = useRest();
  const notify = useApp((s) => s.settings.restNotifications);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!endAt) return;
    const iv = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(iv);
  }, [endAt]);

  if (!endAt) return null;
  const left = (endAt - now) / 1000;
  const pct = Math.max(0, Math.min(1, left / Math.max(1, total)));

  return (
    <div className="animate-sheet-up overflow-hidden rounded-2xl border border-kcal/30 bg-surface-2">
      <div className="h-1 bg-kcal transition-[width] duration-300 ease-linear" style={{ width: `${pct * 100}%` }} />
      <div className="flex items-center gap-2 px-3 py-2">
        <Timer className="h-5 w-5 text-kcal" />
        <div className="min-w-0 flex-1">
          <div className="num text-2xl leading-none font-bold">{mmss(left)}</div>
          <div className="truncate text-[11px] text-muted">Repos · {label}</div>
        </div>
        <button
          className="press h-10 rounded-xl bg-surface-3 px-3 text-sm font-semibold"
          onClick={() => {
            haptic.tap();
            adjust(-15, notify);
          }}
        >
          −15 s
        </button>
        <button
          className="press h-10 rounded-xl bg-surface-3 px-3 text-sm font-semibold"
          onClick={() => {
            haptic.tap();
            adjust(15, notify);
          }}
        >
          +15 s
        </button>
        <button
          aria-label="Passer le repos"
          className="press grid h-10 w-10 place-items-center rounded-xl bg-surface-3"
          onClick={() => {
            haptic.tap();
            stop();
          }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
