import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../store/app';
import { getExercises, getTemplates, saveTemplate, deleteTemplate } from '../../db/training';
import type { Exercise } from '../../types';
import { MUSCLE_LABEL } from '../../lib/muscles';
import { haptic } from '../../lib/haptics';
import { Button, IconButton, NumberField, Screen, TextField, Empty } from '../../components/ui';
import { confirmAction } from '../../components/Confirm';

interface Item {
  key: string;
  exerciseId: string;
  sets: number;
  reps: number;
  restSec: number;
}

export function TemplateEdit({ id }: { id?: string }) {
  const push = useApp((s) => s.push);
  const pop = useApp((s) => s.pop);
  const bump = useApp((s) => s.bump);
  const defaultRest = useApp((s) => s.settings.restSeconds);
  const [name, setName] = useState('');
  const [items, setItems] = useState<Item[]>([]);
  const [exMap, setExMap] = useState<Map<string, Exercise>>(new Map());
  const [loaded, setLoaded] = useState(!id);

  useEffect(() => {
    getExercises(true).then((list) => setExMap(new Map(list.map((e) => [e.id, e]))));
    if (!id) return;
    getTemplates().then((tpls) => {
      const t = tpls.find((x) => x.id === id);
      if (t) {
        setName(t.name);
        setItems(t.items.map((i) => ({ key: i.id, exerciseId: i.exerciseId, sets: i.sets, reps: i.reps, restSec: i.restSec })));
      }
      setLoaded(true);
    });
  }, [id]);

  const addExercise = () =>
    push({
      name: 'exercisePicker',
      title: 'Ajouter à la séance type',
      onPick: (exerciseId) => {
        getExercises(true).then((list) => setExMap(new Map(list.map((e) => [e.id, e]))));
        setItems((s) => [...s, { key: `${Date.now()}`, exerciseId, sets: 3, reps: 10, restSec: defaultRest }]);
      },
    });

  const move = (i: number, d: -1 | 1) => {
    haptic.select();
    setItems((s) => {
      const n = [...s];
      const j = i + d;
      if (j < 0 || j >= n.length) return s;
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  };

  return (
    <Screen
      title={id ? 'Modifier la séance type' : 'Nouvelle séance type'}
      right={
        id ? (
          <IconButton
            label="Supprimer la séance type"
            onClick={async () => {
              const ok = await confirmAction({
                title: `Supprimer « ${name} » ?`,
                message: "L'historique des séances déjà réalisées est conservé.",
                confirmLabel: 'Supprimer la séance type',
                danger: true,
              });
              if (!ok) return;
              await deleteTemplate(id);
              bump();
              pop();
            }}
          >
            <Trash2 className="h-5 w-5 text-danger" />
          </IconButton>
        ) : undefined
      }
      footer={
        <Button
          variant="primary"
          size="lg"
          full
          disabled={!name.trim() || !items.length}
          onClick={async () => {
            await saveTemplate({ id, name }, items);
            haptic.success();
            bump();
            pop();
          }}
        >
          Enregistrer la séance type
        </Button>
      }
    >
      {loaded && (
        <div className="space-y-4 pt-4">
          <TextField label="Nom" value={name} onChange={setName} placeholder="Ex. Pecs / Épaules" />
          {items.length === 0 && <Empty title="Aucun exercice" text="Ajoute les exercices dans l'ordre où tu les fais." />}
          {items.map((it, i) => {
            const ex = exMap.get(it.exerciseId);
            return (
              <div key={it.key} className="rounded-2xl border border-line bg-surface p-3">
                <div className="mb-2 flex items-center gap-1">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{ex?.name ?? 'Exercice'}</div>
                    {ex && <div className="text-xs text-muted">{MUSCLE_LABEL[ex.primaryMuscle]}</div>}
                  </div>
                  <IconButton label="Monter" className="h-9 w-9 text-muted" onClick={() => move(i, -1)} disabled={i === 0}>
                    <ArrowUp className="h-4 w-4" />
                  </IconButton>
                  <IconButton label="Descendre" className="h-9 w-9 text-muted" onClick={() => move(i, 1)} disabled={i === items.length - 1}>
                    <ArrowDown className="h-4 w-4" />
                  </IconButton>
                  <IconButton label="Retirer" className="h-9 w-9 text-faint" onClick={() => setItems((s) => s.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <NumberField compact integer label="Séries" value={it.sets} min={1} max={12} onChange={(v) => setItems((s) => s.map((x, j) => (j === i ? { ...x, sets: v ?? 1 } : x)))} />
                  <NumberField compact integer label="Reps" value={it.reps} min={1} max={50} onChange={(v) => setItems((s) => s.map((x, j) => (j === i ? { ...x, reps: v ?? 1 } : x)))} />
                  <NumberField compact integer label="Repos (s)" value={it.restSec} min={15} max={600} onChange={(v) => setItems((s) => s.map((x, j) => (j === i ? { ...x, restSec: v ?? 90 } : x)))} />
                </div>
              </div>
            );
          })}
          <Button full icon={<Plus className="h-4 w-4" />} onClick={addExercise}>
            Ajouter un exercice
          </Button>
        </div>
      )}
    </Screen>
  );
}
