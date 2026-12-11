import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import type { Exercise } from '../../types';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getExercises } from '../../db/training';
import { MUSCLES, MUSCLE_LABEL } from '../../lib/muscles';
import { IconButton, Screen, TextField, Chip } from '../../components/ui';
import { ExerciseEditSheet } from './ExerciseEditSheet';

/** Liste d'exercices regroupée par muscle — mode sélection (picker) ou bibliothèque. */
function ExerciseList({ onTap, showArchived }: { onTap: (e: Exercise) => void; showArchived?: boolean }) {
  const [q, setQ] = useState('');
  const { data } = useQuery(() => getExercises(!!showArchived), [showArchived]);
  const groups = useMemo(() => {
    const list = (data ?? []).filter((e) => e.name.toLowerCase().includes(q.trim().toLowerCase()));
    return MUSCLES.map((m) => ({ m, items: list.filter((e) => e.primaryMuscle === m) })).filter((g) => g.items.length);
  }, [data, q]);

  return (
    <div className="space-y-4 pt-4">
      <TextField value={q} onChange={setQ} placeholder="Rechercher un exercice…" right={<Search className="m-2 h-5 w-5 text-faint" />} />
      {groups.map((g) => (
        <div key={g.m}>
          <div className="mb-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-muted">{MUSCLE_LABEL[g.m]}</div>
          <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
            {g.items.map((e, i) => (
              <li key={e.id} className={i ? 'border-t border-line' : ''}>
                <button className="press flex w-full items-center gap-2 px-4 py-3 text-left active:bg-surface-2" onClick={() => onTap(e)}>
                  <span className={`flex-1 text-[15px] ${e.archived ? 'text-faint line-through' : ''}`}>{e.name}</span>
                  {e.secondary.length > 0 && (
                    <span className="text-[11px] text-faint">+ {e.secondary.map((s) => MUSCLE_LABEL[s]).join(', ')}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ExercisePicker({ title, onPick }: { title?: string; onPick: (id: string) => void }) {
  const pop = useApp((s) => s.pop);
  const [creating, setCreating] = useState(false);
  return (
    <Screen
      title={title ?? 'Choisir un exercice'}
      right={
        <IconButton label="Créer un exercice" onClick={() => setCreating(true)}>
          <Plus className="h-5 w-5" />
        </IconButton>
      }
    >
      <ExerciseList
        onTap={(e) => {
          pop();
          onPick(e.id);
        }}
      />
      <ExerciseEditSheet
        open={creating}
        exercise={null}
        onClose={() => setCreating(false)}
        onSaved={(id) => {
          pop();
          onPick(id);
        }}
      />
    </Screen>
  );
}

export function ExerciseLibrary() {
  const push = useApp((s) => s.push);
  const [creating, setCreating] = useState(false);
  const [archived, setArchived] = useState(false);
  return (
    <Screen
      title="Bibliothèque d'exercices"
      right={
        <IconButton label="Créer un exercice" onClick={() => setCreating(true)}>
          <Plus className="h-5 w-5" />
        </IconButton>
      }
    >
      <div className="pt-3">
        <Chip active={archived} onClick={() => setArchived((a) => !a)}>
          Afficher les archivés
        </Chip>
      </div>
      <ExerciseList showArchived={archived} onTap={(e) => push({ name: 'exercise', id: e.id })} />
      <ExerciseEditSheet open={creating} exercise={null} onClose={() => setCreating(false)} />
    </Screen>
  );
}
