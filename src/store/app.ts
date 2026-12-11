import { create } from 'zustand';
import type { MealSlot, Settings } from '../types';
import { DEFAULT_SETTINGS, saveSettings } from '../db/settings';
import { setHapticsEnabled } from '../lib/haptics';
import { todayKey } from '../lib/dates';

export type Tab = 'home' | 'journal' | 'training' | 'track';

export interface AddTarget {
  date: string;
  meal: MealSlot;
}

export type Route =
  | { name: 'addPhoto'; target: AddTarget }
  | { name: 'addBarcode'; target: AddTarget }
  | { name: 'addLabel'; target: AddTarget }
  | { name: 'addText'; target: AddTarget }
  | { name: 'addManual'; target: AddTarget }
  | { name: 'addFavorites'; target: AddTarget }
  | { name: 'settings' }
  | { name: 'containers' }
  | { name: 'workout'; id: string }
  | { name: 'exercisePicker'; title?: string; onPick: (exerciseId: string) => void }
  | { name: 'exerciseLibrary' }
  | { name: 'templateEdit'; id?: string }
  | { name: 'exercise'; id: string }
  | { name: 'sleepForm'; date: string }
  | { name: 'photoCompare' }
  | { name: 'stats' }
  | { name: 'coach' }
  | { name: 'dayAnalysis'; date: string };

export interface Toast {
  id: number;
  text: string;
  tone: 'default' | 'success' | 'warning' | 'error';
  action?: { label: string; run: () => void };
}

interface AppState {
  ready: boolean;
  settings: Settings;
  /** Incrémenté à chaque écriture en base : toutes les vues abonnées se rafraîchissent. */
  version: number;
  tab: Tab;
  stack: Route[];
  journalDate: string;
  addSheet: AddTarget | null;
  toasts: Toast[];
  today: string;

  setReady(s: Settings): void;
  bump(): void;
  updateSettings(patch: Partial<Settings>): Promise<void>;
  setTab(t: Tab): void;
  push(r: Route): void;
  pop(): void;
  replaceTop(r: Route): void;
  setJournalDate(d: string): void;
  openAdd(t: AddTarget | null): void;
  toast(text: string, opts?: Partial<Omit<Toast, 'id' | 'text'>>): void;
  dismissToast(id: number): void;
  refreshToday(): void;
}

let toastSeq = 1;

export const useApp = create<AppState>((set, get) => ({
  ready: false,
  settings: { ...DEFAULT_SETTINGS },
  version: 0,
  tab: 'home',
  stack: [],
  journalDate: todayKey(),
  addSheet: null,
  toasts: [],
  today: todayKey(),

  setReady: (s) => {
    setHapticsEnabled(s.haptics);
    set({ ready: true, settings: s });
  },
  bump: () => set((st) => ({ version: st.version + 1 })),
  updateSettings: async (patch) => {
    const next = { ...get().settings, ...patch };
    setHapticsEnabled(next.haptics);
    set({ settings: next });
    await saveSettings(next);
    set((st) => ({ version: st.version + 1 }));
  },
  setTab: (t) => set({ tab: t, stack: [] }),
  push: (r) => set((st) => ({ stack: [...st.stack, r], addSheet: null })),
  pop: () => set((st) => ({ stack: st.stack.slice(0, -1) })),
  replaceTop: (r) => set((st) => ({ stack: [...st.stack.slice(0, -1), r] })),
  setJournalDate: (d) => set({ journalDate: d }),
  openAdd: (t) => set({ addSheet: t }),
  toast: (text, opts) => {
    const id = toastSeq++;
    const t: Toast = { id, text, tone: opts?.tone ?? 'default', action: opts?.action };
    set((st) => ({ toasts: [...st.toasts.slice(-2), t] }));
    setTimeout(() => get().dismissToast(id), opts?.action ? 5000 : 2800);
  },
  dismissToast: (id) => set((st) => ({ toasts: st.toasts.filter((t) => t.id !== id) })),
  refreshToday: () => {
    const t = todayKey();
    if (t !== get().today) set({ today: t, version: get().version + 1 });
  },
}));

/** Raccourcis hors composants React */
export const app = {
  get: () => useApp.getState(),
  bump: () => useApp.getState().bump(),
  toast: (text: string, opts?: Partial<Omit<Toast, 'id' | 'text'>>) => useApp.getState().toast(text, opts),
};
