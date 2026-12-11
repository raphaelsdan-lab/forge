import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App as CapApp } from '@capacitor/app';
import '@fontsource-variable/inter';
import './index.css';
import { App } from './App';
import { openDriver } from './db/driver';
import { migrate } from './db/schema';
import { seedIfEmpty } from './db/seed';
import { loadSettings } from './db/settings';
import { useApp } from './store/app';
import { handleBackPress } from './hooks/useBack';
import { runAutoBackupIfDue } from './lib/backup';
import { isNative, errorMessage } from './lib/platform';
import { ensureNotificationPermission, onNotificationTap } from './lib/notifications';
import { planReminders, planRemindersSoon } from './services/reminders';
import { defaultMealForNow } from './lib/nutrition';
import { todayKey } from './lib/dates';

let backupRunning = false;
async function autoBackup() {
  if (backupRunning) return;
  backupRunning = true;
  try {
    const st = useApp.getState();
    const patch = await runAutoBackupIfDue(st.settings);
    if (patch) await st.updateSettings(patch);
  } finally {
    backupRunning = false;
  }
}

function registerNativeListeners() {
  if (!isNative) return;
  CapApp.addListener('backButton', () => {
    if (handleBackPress()) return; // feuille / dialogue ouvert
    const st = useApp.getState();
    if (st.stack.length) {
      st.pop();
      return;
    }
    if (st.tab !== 'home') {
      st.setTab('home');
      return;
    }
    void CapApp.minimizeApp();
  });
  CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) return;
    useApp.getState().refreshToday();
    void autoBackup();
    planRemindersSoon(useApp.getState().settings, 1500);
  });

  // Toucher une notification ouvre le bon écran
  onNotificationTap((route) => {
    const st = useApp.getState();
    const today = todayKey();
    switch (route) {
      case 'sleep':
        st.setTab('home');
        st.push({ name: 'sleepForm', date: today });
        break;
      case 'coach':
        st.setTab('home');
        st.push({ name: 'coach' });
        break;
      case 'training':
        st.setTab('training');
        break;
      case 'weight':
        st.setTab('track');
        break;
      case 'journal':
        st.setJournalDate(today);
        st.setTab('journal');
        break;
      case 'add':
        st.setTab('home');
        st.openAdd({ date: today, meal: defaultMealForNow() });
        break;
      case 'workout':
        if (st.settings.activeWorkoutId) st.push({ name: 'workout', id: st.settings.activeWorkoutId });
        break;
      default:
        st.setTab('home');
    }
  });

  // Toute modification de données (repas, eau, créatine, nuit…) met les rappels à jour
  useApp.subscribe((st, prev) => {
    if (st.version !== prev.version) planRemindersSoon(st.settings);
  });
}

async function setupReminders() {
  if (!isNative) return;
  const st = useApp.getState();
  if (!st.settings.onboarded) return;
  if (st.settings.reminders.enabled && !st.settings.notifAsked) {
    await ensureNotificationPermission();
    await st.updateSettings({ notifAsked: true });
  }
  await planReminders(useApp.getState().settings).catch(() => undefined);
}

function BootError({ message }: { message: string }) {
  return (
    <div style={{ padding: 32, color: '#f4f4f5', fontFamily: 'system-ui', background: '#000', minHeight: '100vh' }}>
      <h1 style={{ fontSize: 22, fontWeight: 700 }}>Impossible d'ouvrir la base de données</h1>
      <p style={{ color: '#a1a1aa', marginTop: 12, lineHeight: 1.5 }}>{message}</p>
      <p style={{ color: '#a1a1aa', marginTop: 12, lineHeight: 1.5 }}>
        Tes données ne sont pas effacées. Ferme complètement l'application puis rouvre-la.
      </p>
    </div>
  );
}

async function boot() {
  const root = createRoot(document.getElementById('root')!);
  try {
    await openDriver();
    await migrate();
    await seedIfEmpty();
    const settings = await loadSettings();
    useApp.getState().setReady(settings);
    registerNativeListeners();
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
    // Sauvegarde quotidienne silencieuse, après l'affichage
    setTimeout(() => {
      void autoBackup();
      void setupReminders();
    }, 1500);
  } catch (e) {
    console.error(e);
    root.render(<BootError message={errorMessage(e)} />);
  }
}

// Web app (iPhone / navigateur) : fonctionnement hors-ligne
if (!isNative && import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

void boot();
