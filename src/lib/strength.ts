/**
 * 1RM théorique (Epley), corrigé par le RIR : une série de 8 reps à RIR 2
 * équivaut à ~10 reps « à l'échec ». Plafonné à 15 reps effectives (au-delà, peu fiable).
 */
export function e1rm(weight: number | null, reps: number | null, rir: number | null = null): number {
  if (!weight || !reps || weight <= 0 || reps <= 0) return 0;
  const eff = Math.min(15, reps + Math.max(0, rir ?? 0));
  if (eff <= 1) return weight;
  return weight * (1 + eff / 30);
}

export interface SetLike {
  weight: number | null;
  reps: number | null;
  rir: number | null;
}

export function bestE1rm(sets: SetLike[]): number {
  return sets.reduce((m, s) => Math.max(m, e1rm(s.weight, s.reps, s.rir)), 0);
}

export function maxWeight(sets: SetLike[]): number {
  return sets.reduce((m, s) => Math.max(m, s.weight ?? 0), 0);
}

/**
 * Une série est un PR si son e1RM dépasse le meilleur historique (marge 0,5 %),
 * ou si la charge dépasse la charge maximale jamais validée (à reps ≥ 1).
 * Le tout premier passage sur un exercice n'est pas un PR (aucune référence).
 */
export function isPersonalRecord(set: SetLike, history: SetLike[]): boolean {
  if (!history.length) return false;
  const cur = e1rm(set.weight, set.reps, set.rir);
  if (cur <= 0) return false;
  const best = bestE1rm(history);
  const heaviest = maxWeight(history);
  return cur > best * 1.005 || (set.weight ?? 0) > heaviest;
}

export function formatSet(s: SetLike): string {
  const w = s.weight != null ? `${String(Math.round(s.weight * 10) / 10).replace('.', ',')}` : '–';
  const r = s.reps != null ? s.reps : '–';
  return `${w}×${r}`;
}
