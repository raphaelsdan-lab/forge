import { useState } from 'react';
import { Pencil, Trophy } from 'lucide-react';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getExercise, getExerciseSets } from '../../db/training';
import { MUSCLE_LABEL } from '../../lib/muscles';
import { e1rm, formatSet } from '../../lib/strength';
import { formatDayShort } from '../../lib/dates';
import { fmt1 } from '../../lib/format';
import { Card, Empty, IconButton, Screen, SectionTitle, Spinner } from '../../components/ui';
import { LineChart } from '../../components/Charts';
import { ExerciseEditSheet } from './ExerciseEditSheet';

export function ExerciseDetail({ id }: { id: string }) {
  const push = useApp((s) => s.push);
  const [edit, setEdit] = useState(false);
  const { data } = useQuery(async () => {
    const [ex, sets] = await Promise.all([getExercise(id), getExerciseSets(id)]);
    return { ex, sets };
  }, [id]);

  if (!data?.ex) {
    return (
      <Screen title="Exercice">
        <div className="grid h-40 place-items-center">
          <Spinner />
        </div>
      </Screen>
    );
  }
  const { ex, sets } = data;

  // Agrégation par séance
  const sessions = new Map<string, { workoutId: string; date: string; startedAt: number; sets: typeof sets }>();
  for (const s of sets) {
    const cur = sessions.get(s.workoutId) ?? { workoutId: s.workoutId, date: s.date, startedAt: s.startedAt, sets: [] };
    cur.sets.push(s);
    sessions.set(s.workoutId, cur);
  }
  const list = [...sessions.values()].sort((a, b) => a.startedAt - b.startedAt);
  const best1rm = list.map((x) => Math.max(...x.sets.map((s) => e1rm(s.weight, s.reps, s.rir))));
  const topWeight = list.map((x) => Math.max(...x.sets.map((s) => s.weight ?? 0)));
  const allTime1rm = Math.max(0, ...best1rm);
  const allTimeWeight = Math.max(0, ...topWeight);
  const last = list[list.length - 1];
  const first30 = list.find((x) => x.startedAt >= Date.now() - 30 * 86_400_000);
  const trend =
    first30 && last && first30 !== last
      ? (Math.max(...last.sets.map((s) => e1rm(s.weight, s.reps, s.rir))) / Math.max(...first30.sets.map((s) => e1rm(s.weight, s.reps, s.rir))) - 1) * 100
      : null;

  return (
    <Screen
      title={ex.name}
      subtitle={`${MUSCLE_LABEL[ex.primaryMuscle]}${ex.secondary.length ? ` + ${ex.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}` : ''}`}
      right={
        <IconButton label="Modifier l'exercice" onClick={() => setEdit(true)}>
          <Pencil className="h-5 w-5" />
        </IconButton>
      }
    >
      {list.length === 0 ? (
        <Empty title="Pas encore de séries validées" text="Les graphiques apparaîtront après ta première séance." />
      ) : (
        <div className="pt-4">
          <div className="grid grid-cols-3 gap-2">
            <Card className="p-3 text-center">
              <div className="num text-xl font-bold text-carbs">{fmt1(allTime1rm)}</div>
              <div className="text-[11px] text-muted">1RM estimé (kg)</div>
            </Card>
            <Card className="p-3 text-center">
              <div className="num text-xl font-bold">{fmt1(allTimeWeight)}</div>
              <div className="text-[11px] text-muted">Charge max (kg)</div>
            </Card>
            <Card className="p-3 text-center">
              <div className={`num text-xl font-bold ${trend == null ? 'text-faint' : trend >= -2 ? 'text-ok' : 'text-off'}`}>
                {trend == null ? '–' : `${trend > 0 ? '+' : ''}${fmt1(trend)} %`}
              </div>
              <div className="text-[11px] text-muted">Force sur 30 j</div>
            </Card>
          </div>
          {trend != null && (
            <p className="mt-2 px-1 text-xs text-muted">
              {trend >= -2 ? 'Force maintenue malgré la sèche : excellent signal de préservation musculaire.' : 'Légère baisse : vérifie sommeil, protéines et volume.'}
            </p>
          )}

          <SectionTitle>Évolution</SectionTitle>
          <Card>
            <LineChart
              labels={list.map((x) => formatDayShort(x.date))}
              series={[
                { name: '1RM estimé', color: 'var(--color-carbs)', values: best1rm.map((v) => Math.round(v * 10) / 10), unit: ' kg', decimals: 1 },
                { name: 'Charge max', color: 'var(--color-kcal)', values: topWeight, unit: ' kg', decimals: 1 },
              ]}
            />
          </Card>

          <SectionTitle>Séances</SectionTitle>
          <ul className="overflow-hidden rounded-3xl border border-line bg-surface">
            {[...list].reverse().map((x, i) => (
              <li key={x.workoutId} className={i ? 'border-t border-line' : ''}>
                <button className="press flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => push({ name: 'workout', id: x.workoutId })}>
                  <span className="w-16 shrink-0 text-sm text-muted">{formatDayShort(x.date)}</span>
                  <span className="num flex-1 text-sm">{x.sets.map(formatSet).join(' · ')}</span>
                  {x.sets.some((s) => s.isPr) && <Trophy className="h-4 w-4 text-carbs" />}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <ExerciseEditSheet open={edit} exercise={ex} onClose={() => setEdit(false)} />
    </Screen>
  );
}
