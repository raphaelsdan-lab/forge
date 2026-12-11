import { useEffect, useState } from 'react';
import { Copy, Star, Trash2 } from 'lucide-react';
import type { FoodDraft, FoodEntry } from '../types';
import { Sheet } from './Sheet';
import { Button, NumberField, TextField } from './ui';
import { MealSelect } from './food';
import { DatePickerSheet } from './DatePickerSheet';
import { copyEntries, deleteEntry, restoreEntry, saveFavorite, updateEntry } from '../db/food';
import { entryToDraft, macrosOf, per100From } from '../lib/nutrition';
import { app } from '../store/app';
import { haptic } from '../lib/haptics';
import { relativeDayLabel } from '../lib/dates';

// ─── Nom du favori ──────────────────────────────────────────────────────────

export function FavoriteSheet({
  open,
  drafts,
  defaultName,
  onClose,
}: {
  open: boolean;
  drafts: FoodDraft[];
  defaultName: string;
  onClose: () => void;
}) {
  const [name, setName] = useState(defaultName);
  useEffect(() => {
    if (open) setName(defaultName);
  }, [open, defaultName]);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Enregistrer en favori"
      footer={
        <Button
          variant="primary"
          full
          disabled={!drafts.length}
          onClick={async () => {
            await saveFavorite(name, drafts.filter((d) => d.qty > 0));
            haptic.success();
            app.bump();
            app.toast(`« ${name || drafts[0]?.name} » ajouté aux favoris`, { tone: 'success' });
            onClose();
          }}
        >
          Enregistrer le favori
        </Button>
      }
    >
      <TextField label="Nom du favori" value={name} onChange={setName} placeholder="Ex. Shaker post-séance" />
      <p className="mt-3 text-sm text-muted">
        {drafts.length > 1 ? `Repas composé de ${drafts.length} aliments` : '1 aliment'} — réajoutable en un tap depuis « Favoris ».
      </p>
    </Sheet>
  );
}

// ─── Édition d'une entrée existante ─────────────────────────────────────────

export function EntryEditSheet({ entry, onClose }: { entry: FoodEntry | null; onClose: () => void }) {
  const [e, setE] = useState<FoodEntry | null>(entry);
  const [copyOpen, setCopyOpen] = useState(false);
  const [favOpen, setFavOpen] = useState(false);
  useEffect(() => setE(entry), [entry]);

  if (!e) return <Sheet open={false} onClose={onClose}>{null}</Sheet>;
  const m = macrosOf(e);

  const setTotal = (key: 'kcal' | 'protein' | 'carbs' | 'fat', v: number | null) => {
    const next = { ...m, [key]: v ?? 0 };
    setE({ ...e, ...per100From(next, e.qty) });
  };

  return (
    <>
      <Sheet
        open={!!entry}
        onClose={onClose}
        title="Modifier l'aliment"
        footer={
          <Button
            variant="primary"
            full
            onClick={async () => {
              await updateEntry({ ...e, qty: Math.max(0.1, e.qty) });
              haptic.success();
              app.bump();
              onClose();
            }}
          >
            Enregistrer les modifications
          </Button>
        }
      >
        <div className="space-y-4">
          <TextField label="Nom" value={e.name} onChange={(name) => setE({ ...e, name })} />
          <NumberField
            label={`Quantité (${e.unit}) — les macros suivent proportionnellement`}
            value={e.qty}
            suffix={e.unit}
            decimals={0}
            onChange={(v) => setE({ ...e, qty: v ?? 0 })}
          />
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted">Valeurs pour cette quantité</div>
            <div className="grid grid-cols-4 gap-2">
              <NumberField compact label="kcal" value={m.kcal} decimals={0} onChange={(v) => setTotal('kcal', v)} />
              <NumberField compact label="Prot." value={m.protein} onChange={(v) => setTotal('protein', v)} />
              <NumberField compact label="Gluc." value={m.carbs} onChange={(v) => setTotal('carbs', v)} />
              <NumberField compact label="Lip." value={m.fat} onChange={(v) => setTotal('fat', v)} />
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-xs font-medium text-muted">Repas</div>
            <MealSelect value={e.meal} onChange={(meal) => setE({ ...e, meal })} />
          </div>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <Button size="sm" icon={<Copy className="h-4 w-4" />} onClick={() => setCopyOpen(true)}>
              Dupliquer
            </Button>
            <Button size="sm" icon={<Star className="h-4 w-4" />} onClick={() => setFavOpen(true)}>
              Favori
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                const snapshot = entry!;
                await deleteEntry(snapshot.id);
                haptic.medium();
                app.bump();
                onClose();
                app.toast(`« ${snapshot.name} » supprimé`, {
                  action: {
                    label: 'Annuler',
                    run: () => {
                      restoreEntry(snapshot).then(() => app.bump());
                    },
                  },
                });
              }}
            >
              Supprimer
            </Button>
          </div>
        </div>
      </Sheet>
      <DatePickerSheet
        open={copyOpen}
        title="Dupliquer vers…"
        initial={e.date}
        confirmLabel={(l) => `Copier vers ${l}`}
        onClose={() => setCopyOpen(false)}
        onPick={async (d) => {
          await copyEntries([e], d);
          setCopyOpen(false);
          haptic.success();
          app.bump();
          app.toast(`Copié vers ${relativeDayLabel(d).toLowerCase()}`, { tone: 'success' });
        }}
      />
      <FavoriteSheet open={favOpen} drafts={[entryToDraft(e)]} defaultName={e.name} onClose={() => setFavOpen(false)} />
    </>
  );
}
