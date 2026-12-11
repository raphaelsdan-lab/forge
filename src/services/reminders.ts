import type { Settings } from '../types';
import { getCreatineStreak, getDayTotals, getHabits } from '../db/food';
import { getSleep, getWeights } from '../db/body';
import { getTemplates, getWorkoutsByDateRange } from '../db/training';
import { refreshRecovery, suggestTemplate } from './recovery';
import { READY_THRESHOLD } from '../lib/recovery';
import { MUSCLE_LABEL } from '../lib/muscles';
import { addDays, combineDateTime, fromKey, todayKey, weekStart } from '../lib/dates';
import { fmt1, fmtInt } from '../lib/format';
import { quoteFor } from '../lib/coach';
import { replaceReminders, type PlannedReminder } from '../lib/notifications';
import { isNative } from '../lib/platform';
import { getCardioRange } from '../db/cardio';

const DAYS_AHEAD = 7;

/**
 * Planifie les rappels des 7 prochains jours.
 * Le contenu du jour est personnalisé (kcal restantes, muscles prêts…) et les rappels
 * déjà « accomplis » aujourd'hui sont retirés (nuit saisie, créatine prise, pesée faite…).
 * Rappelé à chaque ouverture de l'app et après chaque modification de données.
 */
export async function planReminders(s: Settings): Promise<void> {
  if (!isNative) return;
  const r = s.reminders;
  if (!r.enabled) {
    await replaceReminders([]);
    return;
  }
  const today = todayKey();
  const [habits, sleep, totals, weightsToday, streak, workoutsToday, templates] = await Promise.all([
    getHabits(today),
    getSleep(today),
    getDayTotals(today),
    getWeights(today, today),
    getCreatineStreak(today),
    getWorkoutsByDateRange(today, today),
    getTemplates(),
  ]);
  const rec = r.training && s.trainingFocus !== 'cardio' ? await refreshRecovery(s) : [];
  const cardioWeek = s.trainingFocus !== 'strength' ? await getCardioRange(weekStart(today), addDays(weekStart(today), 6)) : [];

  const list: PlannedReminder[] = [];
  let id = 2000;
  const push = (date: string, time: string, title: string, body: string, route: string) => {
    if (id >= 2999) return;
    list.push({ id: id++, at: new Date(combineDateTime(date, time)), title, body, route });
  };

  for (let d = 0; d < DAYS_AHEAD; d++) {
    const day = addDays(today, d);
    const isToday = d === 0;
    const weekday = fromKey(day).getDay();

    if (r.motivation) push(day, r.motivationTime, 'Forge 🔥', quoteFor(day, Number(r.motivationTime.slice(0, 2))), 'coach');

    if (r.sleep && !(isToday && sleep)) {
      push(day, r.sleepTime, 'Comment as-tu dormi ? 🌙', '10 secondes pour noter ta nuit : ta récupération musculaire s’ajuste.', 'sleep');
    }

    if (r.weighIn && r.weighInDays.includes(weekday) && !(isToday && weightsToday.length)) {
      push(day, r.weighInTime, 'Pesée du matin ⚖️', 'À jeun, après les toilettes. C’est la tendance sur 7 jours qui compte.', 'weight');
    }

    if (s.creatineEnabled && r.creatine && !(isToday && habits.creatine)) {
      const body =
        isToday && streak > 1
          ? `${fmt1(s.creatineGrams)} g aujourd’hui pour garder ta série de ${streak} jours 💊`
          : `N’oublie pas tes ${fmt1(s.creatineGrams)} g de créatine 💊`;
      push(day, r.creatineTime, 'Créatine', body, 'home');
    }

    if (r.water) {
      for (const t of r.waterTimes) {
        if (isToday && habits.waterMl >= s.waterGoalMl) break;
        const body = isToday
          ? `${fmt1(habits.waterMl / 1000)} L sur ${fmt1(s.waterGoalMl / 1000)} L pour l’instant. Un grand verre ? 💧`
          : `Un grand verre d’eau maintenant ? Objectif ${fmt1(s.waterGoalMl / 1000)} L 💧`;
        push(day, t, 'Hydratation', body, 'home');
      }
    }

    // Cardio : rappel si l'objectif de la semaine n'est pas encore atteint
    if (r.training && s.trainingFocus !== 'strength' && s.cardioPerWeek > 0 && d === 0) {
      const done = cardioWeek.length;
      const doneToday = cardioWeek.some((c) => c.date === today);
      if (!doneToday && done < s.cardioPerWeek) {
        push(
          day,
          r.trainingTime,
          'Séance cardio ? 🔥',
          `${done}/${s.cardioPerWeek} cette semaine.${s.cardioEatBackPct ? ` 30 min de tapis incliné ≈ +${fmtInt((280 * s.cardioEatBackPct) / 100)} kcal de marge ce soir.` : ''}`,
          'training',
        );
      }
    }

    if (r.training && s.trainingFocus !== 'cardio' && d <= 1) {
      const at = combineDateTime(day, r.trainingTime);
      const ready = rec.filter((m) => m.pct >= READY_THRESHOLD || (m.readyAt != null && m.readyAt <= at));
      const trainedToday = isToday && workoutsToday.length > 0;
      if (!trainedToday && ready.length >= 2) {
        const sugg = suggestTemplate(templates, rec);
        const names = ready.slice(0, 3).map((m) => MUSCLE_LABEL[m.muscle]).join(', ');
        push(
          day,
          r.trainingTime,
          'Prêt pour la séance 💪',
          `${names} récupérés à 100 %.${sugg ? ` Séance suggérée : ${sugg.template.name}.` : ''}`,
          'training',
        );
      }
    }

    if (r.evening) {
      let body = 'Bilan du jour : tout est saisi ? Un repas oublié fausse la moyenne 📝';
      if (isToday && totals.entries > 0) {
        const kLeft = s.kcalGoal - totals.kcal;
        const pLeft = s.proteinGoal - totals.protein;
        body =
          pLeft > 0
            ? `Encore ${fmtInt(pLeft)} g de protéines et ${fmtInt(Math.max(0, kLeft))} kcal de marge pour finir la journée.`
            : kLeft >= 0
              ? `Protéines atteintes ✓ et ${fmtInt(kLeft)} kcal de marge. Journée réussie 🔥`
              : `Protéines atteintes ✓. Petit dépassement de ${fmtInt(-kLeft)} kcal : le lissage s’en occupe.`;
      }
      push(day, r.eveningTime, 'Bilan du soir', body, 'journal');
    }
  }

  await replaceReminders(list);
}

let timer: ReturnType<typeof setTimeout> | null = null;
/** Version différée (évite de reprogrammer à chaque frappe). */
export function planRemindersSoon(s: Settings, delay = 3000) {
  if (!isNative) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void planReminders(s).catch(() => undefined), delay);
}
