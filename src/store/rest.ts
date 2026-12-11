import { create } from 'zustand';
import { cancelRestEnd, scheduleRestEnd } from '../lib/notifications';

interface RestState {
  endAt: number | null;
  total: number; // secondes
  label: string;
  start(seconds: number, label: string, notify: boolean): void;
  adjust(deltaSec: number, notify: boolean): void;
  stop(): void;
}

/** Chrono de repos global : survit à la navigation, basé sur l'horloge (fiable écran verrouillé). */
export const useRest = create<RestState>((set, get) => ({
  endAt: null,
  total: 0,
  label: '',
  start: (seconds, label, notify) => {
    const endAt = Date.now() + seconds * 1000;
    set({ endAt, total: seconds, label });
    if (notify) void scheduleRestEnd(endAt, label);
  },
  adjust: (delta, notify) => {
    const { endAt, total, label } = get();
    if (!endAt) return;
    const next = Math.max(Date.now() + 1000, endAt + delta * 1000);
    set({ endAt: next, total: Math.max(5, total + delta) });
    if (notify) void scheduleRestEnd(next, label);
  },
  stop: () => {
    set({ endAt: null });
    void cancelRestEnd();
  },
}));
