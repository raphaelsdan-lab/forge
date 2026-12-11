// ─── Domaine : types partagés de toute l'application ────────────────────────

export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner';
export type QtyUnit = 'g' | 'ml';
export type FoodSource = 'photo' | 'barcode' | 'label' | 'text' | 'manual' | 'favorite' | 'copy';

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** Valeurs nutritionnelles pour 100 g (ou 100 ml). */
export interface Per100 {
  kcal100: number;
  p100: number;
  c100: number;
  f100: number;
}

/** Ligne alimentaire « brouillon » (avant insertion) – utilisée par l'IA, le scanner, les favoris. */
export interface FoodDraft extends Per100 {
  key: string;
  name: string;
  qty: number;
  unit: QtyUnit;
  hidden: boolean; // matière grasse / sauce cachée
  confidence?: number;
}

export interface FoodEntry extends Per100 {
  id: string;
  date: string; // YYYY-MM-DD
  meal: MealSlot;
  name: string;
  qty: number;
  unit: QtyUnit;
  source: FoodSource;
  hidden: number; // 0 | 1
  groupId: string | null;
  createdAt: number;
}

export interface DayTotals extends Macros {
  date: string;
  entries: number;
}

export interface Favorite {
  id: string;
  name: string;
  items: FoodDraft[];
  useCount: number;
  lastUsed: number | null;
  createdAt: number;
}

export type ContainerKind = 'plate' | 'bowl' | 'box';

export interface Container {
  id: string;
  name: string;
  kind: ContainerKind;
  circumferenceCm: number;
  depthCm: number | null;
  createdAt: number;
}

export interface Product {
  barcode: string;
  name: string;
  brand: string | null;
  kcal100: number;
  p100: number;
  c100: number;
  f100: number;
  unit: QtyUnit;
  servingQty: number | null;
  /** Contenance du produit entier (g ou ml), ex. canette de 500 ml. */
  packageQty: number | null;
  imageUrl: string | null;
  fetchedAt: number;
}

export interface Habits {
  date: string;
  waterMl: number;
  creatine: number; // 0 | 1
}

// ─── Entraînement ───────────────────────────────────────────────────────────

export type Muscle =
  | 'shoulders'
  | 'chest'
  | 'back'
  | 'biceps'
  | 'triceps'
  | 'quads'
  | 'hamstrings'
  | 'abs';

export interface Exercise {
  id: string;
  name: string;
  primaryMuscle: Muscle;
  secondary: Muscle[];
  archived: number;
  createdAt: number;
}

export interface Template {
  id: string;
  name: string;
  position: number;
  createdAt: number;
}

export interface TemplateExercise {
  id: string;
  templateId: string;
  exerciseId: string;
  position: number;
  sets: number;
  reps: number;
  restSec: number;
}

export interface Workout {
  id: string;
  date: string;
  templateId: string | null;
  name: string;
  startedAt: number;
  endedAt: number | null;
  note: string | null;
}

export interface WorkoutSet {
  id: string;
  workoutId: string;
  exerciseId: string;
  exOrder: number;
  setIndex: number;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  done: number;
  doneAt: number | null;
  isPr: number;
  restSec: number;
}

// ─── Sommeil & corps ────────────────────────────────────────────────────────

export interface SleepLog {
  date: string; // date du réveil
  bedAt: number; // timestamp ms
  wakeAt: number;
  quality: number; // 1..5
  deepMin: number | null;
  remMin: number | null;
  awakeMin: number | null;
  watchScore: number | null;
  note: string | null;
}

export interface BodyWeight {
  date: string;
  kg: number;
}

export type PhotoPose = 'front' | 'side' | 'back';

export interface ProgressPhoto {
  id: string;
  date: string;
  pose: PhotoPose;
  ref: string; // chemin interne privé (natif) ou data URL (web/dev)
  createdAt: number;
}

export interface MuscleRecoveryRow {
  muscle: Muscle;
  pct: number;
  readyAt: number | null;
  lastTrainedAt: number | null;
  updatedAt: number;
  factors: string; // JSON des facteurs explicatifs
}

// ─── Réglages ───────────────────────────────────────────────────────────────

export interface ReminderSettings {
  enabled: boolean;
  sleep: boolean;
  sleepTime: string; // HH:MM
  creatine: boolean;
  creatineTime: string;
  water: boolean;
  waterTimes: string[];
  evening: boolean;
  eveningTime: string;
  weighIn: boolean;
  weighInTime: string;
  weighInDays: number[]; // 0 = dimanche … 6 = samedi
  motivation: boolean;
  motivationTime: string;
  training: boolean;
  trainingTime: string;
}

export type Sex = 'male' | 'female';
export type Lifestyle = 'sedentary' | 'light' | 'moderate' | 'active';
export type Goal = 'cut' | 'maintain' | 'gain';
export type TrainingFocus = 'strength' | 'cardio' | 'mixed';

export type CardioType = 'treadmill' | 'walk' | 'run' | 'bike' | 'elliptical' | 'stairs' | 'rower' | 'hiit' | 'other';

export interface CardioSession {
  id: string;
  date: string;
  type: CardioType;
  durationMin: number;
  speedKmh: number | null;
  inclinePct: number | null;
  /** Calories actives retenues (saisies depuis la montre/le tapis, ou estimées). */
  kcal: number;
  kcalSource: 'device' | 'estimate';
  avgHr: number | null;
  note: string | null;
  createdAt: number;
}

export interface Settings {
  onboarded: boolean;
  kcalGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
  waterGoalMl: number;
  creatineGrams: number;
  kcalOverTolPct: number;
  kcalUnderTolPct: number;
  proteinTolPct: number;
  smoothingApply: boolean;
  smoothingDays: number;
  smoothingMaxPct: number;
  apiKey: string;
  primaryModel: string;
  fallbackModel: string;
  primaryDailyLimit: number;
  fallbackDailyLimit: number;
  defaultContainerId: string | null;
  restSeconds: number;
  restNotifications: boolean;
  autoBackup: boolean;
  backupKeep: number;
  lastAutoBackup: string | null;
  lastBackupError: string | null;
  haptics: boolean;
  sleepTargetH: number;
  targetWeightKg: number | null;
  reminders: ReminderSettings;
  notifAsked: boolean;
  // ── Profil (calcul automatique des besoins) ──
  profileName: string;
  sex: Sex | null;
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  lifestyle: Lifestyle;
  goal: Goal;
  deficitPct: number;
  trainingFocus: TrainingFocus;
  strengthPerWeek: number;
  cardioPerWeek: number;
  creatineEnabled: boolean;
  /** Part des calories de cardio ajoutée au budget du jour (0–100). */
  cardioEatBackPct: number;
  /** Date de la dernière sauvegarde manuelle (rappel sur la web app, sans sauvegarde automatique). */
  lastManualBackup: string | null;
  activeWorkoutId: string | null;
}
