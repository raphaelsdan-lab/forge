import { db } from './driver';
import type { ReminderSettings, Settings } from '../types';

export const DEFAULT_REMINDERS: ReminderSettings = {
  enabled: true,
  sleep: true,
  sleepTime: '08:30',
  creatine: true,
  creatineTime: '12:30',
  water: false,
  waterTimes: ['10:30', '15:00', '17:30'],
  evening: true,
  eveningTime: '20:30',
  weighIn: true,
  weighInTime: '07:30',
  weighInDays: [1, 3, 5],
  motivation: true,
  motivationTime: '09:00',
  training: true,
  trainingTime: '17:00',
};

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  kcalGoal: 2000,
  proteinGoal: 155,
  carbsGoal: 200,
  fatGoal: 65,
  waterGoalMl: 2500,
  creatineGrams: 5,
  kcalOverTolPct: 5,
  kcalUnderTolPct: 20,
  proteinTolPct: 5,
  smoothingApply: false,
  smoothingDays: 3,
  smoothingMaxPct: 12,
  apiKey: '',
  primaryModel: 'gemini-3.8-flash',
  fallbackModel: 'gemini-3.5-flash-lite',
  primaryDailyLimit: 20,
  fallbackDailyLimit: 500,
  defaultContainerId: null,
  restSeconds: 120,
  restNotifications: true,
  autoBackup: true,
  backupKeep: 14,
  lastAutoBackup: null,
  lastBackupError: null,
  haptics: true,
  sleepTargetH: 8,
  targetWeightKg: null,
  reminders: { ...DEFAULT_REMINDERS },
  notifAsked: false,
  profileName: '',
  sex: null,
  age: null,
  heightCm: null,
  weightKg: null,
  lifestyle: 'light',
  goal: 'cut',
  deficitPct: 20,
  trainingFocus: 'strength',
  strengthPerWeek: 4,
  cardioPerWeek: 0,
  creatineEnabled: true,
  cardioEatBackPct: 50,
  lastManualBackup: null,
  activeWorkoutId: null,
};

const KEY = 'app';

export async function loadSettings(): Promise<Settings> {
  const row = await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', [KEY]);
  if (!row) return { ...DEFAULT_SETTINGS };
  try {
    const parsed = JSON.parse(row.value) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...parsed, reminders: { ...DEFAULT_REMINDERS, ...(parsed.reminders ?? {}) } };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [KEY, JSON.stringify(s)]);
}
