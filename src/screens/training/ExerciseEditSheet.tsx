import { useEffect, useState } from 'react';
import type { Exercise, Muscle } from '../../types';
import { Sheet } from '../../components/Sheet';
import { Button, Chip, Label, TextField } from '../../components/ui';
import { MUSCLES, MUSCLE_LABEL } from '../../lib/muscles';
import { saveExercise, archiveExercise } from '../../db/training';
import { app } from '../../store/app';
import { haptic } from '../../lib/haptics';

export function ExerciseEditSheet({
  open,
  exercise,
  onClose,
  onSaved,
}: {
  open: boolean;
  exercise: Exercise | null;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [primary, setPrimary] = useState<Muscle>('chest');
  const [secondary, setSecondary] = useState<Muscle[]>([]);

  useEffect(() => {
    if (!open) return;
    setName(exercise?.name ?? '');
    setPrimary(exercise?.primaryMuscle ?? 'chest');
    setSecondary(exercise?.secondary ?? []);
  }, [open, exercise]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={exercise ? "Modifier l'exercice" : 'Nouvel exercice'}
      footer={
        <div className="flex gap-2">
          {exercise && (
            <Button
              variant="danger"
              onClick={async () => {
                await archiveExercise(exercise.id, !exercise.archived);
                app.bump();
                onClose();
              }}
            >
              {exercise.archived ? 'Réactiver' : 'Archiver'}
            </Button>
          )}
          <Button
            variant="primary"
            full
            disabled={!name.trim()}
            onClick={async () => {
              const id = await saveExercise({ id: exercise?.id, name, primaryMuscle: primary, secondary });
              haptic.success();
              app.bump();
              onSaved?.(id);
              onClose();
            }}
          >
            Enregistrer l'exercice
          </Button>
        </div>
      }
    >
      <div className="space-y-5 pb-2">
        <TextField label="Nom" value={name} onChange={setName} placeholder="Ex. Développé couché haltères" />
        <div>
          <Label>Muscle principal</Label>
          <div className="flex flex-wrap gap-2">
            {MUSCLES.map((m) => (
              <Chip
                key={m}
                active={primary === m}
                onClick={() => {
                  setPrimary(m);
                  setSecondary((s) => s.filter((x) => x !== m));
                }}
              >
                {MUSCLE_LABEL[m]}
              </Chip>
            ))}
          </div>
        </div>
        <div>
          <Label>Muscles secondaires (comptent pour moitié dans la récupération)</Label>
          <div className="flex flex-wrap gap-2">
            {MUSCLES.filter((m) => m !== primary).map((m) => (
              <Chip
                key={m}
                active={secondary.includes(m)}
                onClick={() => setSecondary((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}
              >
                {MUSCLE_LABEL[m]}
              </Chip>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}
