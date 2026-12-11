import type { FoodDraft, FoodSource } from '../types';
import type { AddTarget } from '../store/app';
import { app } from '../store/app';
import { addDrafts } from '../db/food';
import { haptic } from '../lib/haptics';
import { MEAL_LABEL, sumMacros } from '../lib/nutrition';
import { fmtInt } from '../lib/format';
import { relativeDayLabel, todayKey } from '../lib/dates';

/** Insère les lignes, notifie, ferme l'écran d'ajout. */
export async function saveDraftsAndClose(target: AddTarget, drafts: FoodDraft[], source: FoodSource) {
  const valid = drafts.filter((d) => d.qty > 0 && d.name.trim());
  if (!valid.length) {
    app.toast('Rien à ajouter : indique au moins une quantité.', { tone: 'warning' });
    return;
  }
  await addDrafts(target.date, target.meal, valid, source);
  haptic.success();
  const kcal = sumMacros(valid).kcal;
  const when = target.date === todayKey() ? '' : ` (${relativeDayLabel(target.date).toLowerCase()})`;
  app.get().pop();
  app.bump();
  app.toast(`+${fmtInt(kcal)} kcal · ${MEAL_LABEL[target.meal]}${when}`, { tone: 'success' });
}
