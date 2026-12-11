import { useState } from 'react';
import { History, Pencil, Plus, Search, Star, Trash2 } from 'lucide-react';
import type { Favorite, FoodEntry } from '../../types';
import { app, type AddTarget } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { addDrafts, deleteEntry, deleteFavorite, getEntries, getFavorites, getRecentFoods, touchFavorite, updateFavorite } from '../../db/food';
import { entryToDraft, macrosOf, sumMacros, MEAL_LABEL } from '../../lib/nutrition';
import { fmtInt } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { Button, Empty, IconButton, NumberField, Screen, Segmented, TextField } from '../../components/ui';
import { MacroLine, TargetBar, DraftEditor } from '../../components/food';
import { Sheet } from '../../components/Sheet';
import { confirmAction } from '../../components/Confirm';

export function AddFavorites({ target: initial }: { target: AddTarget }) {
  const [target, setTarget] = useState(initial);
  const [tab, setTab] = useState<'fav' | 'recent'>('fav');
  const [q, setQ] = useState('');
  const [editFav, setEditFav] = useState<Favorite | null>(null);
  const [recent, setRecent] = useState<FoodEntry | null>(null);
  const [recentQty, setRecentQty] = useState<number | null>(null);

  const { data } = useQuery(async () => {
    const [favs, recents] = await Promise.all([getFavorites(), getRecentFoods(40, q)]);
    return { favs, recents };
  }, [q]);

  const favs = (data?.favs ?? []).filter((f) => f.name.toLowerCase().includes(q.toLowerCase()));

  /** Ajout 1 tap avec possibilité d'annuler. */
  const addFavorite = async (f: Favorite) => {
    const before = new Set((await getEntries(target.date)).map((e) => e.id));
    await addDrafts(target.date, target.meal, f.items, 'favorite');
    await touchFavorite(f.id);
    haptic.success();
    app.bump();
    const kcal = sumMacros(f.items).kcal;
    app.toast(`+${fmtInt(kcal)} kcal · ${f.name}`, {
      tone: 'success',
      action: {
        label: 'Annuler',
        run: async () => {
          const after = await getEntries(target.date);
          for (const e of after) if (!before.has(e.id)) await deleteEntry(e.id);
          app.bump();
        },
      },
    });
  };

  return (
    <Screen title="Favoris & récents" subtitle={`→ ${MEAL_LABEL[target.meal]}`}>
      <TargetBar target={target} onChange={setTarget} />
      <div className="space-y-3 pt-4">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'fav', label: 'Favoris' },
            { value: 'recent', label: 'Récents' },
          ]}
        />
        <TextField value={q} onChange={setQ} placeholder="Rechercher…" right={<Search className="m-2 h-5 w-5 text-faint" />} />

        {tab === 'fav' &&
          (favs.length === 0 ? (
            <Empty
              icon={<Star className="h-8 w-8" />}
              title="Aucun favori"
              text="Sur n'importe quel aliment ou repas, touche ★ pour l'enregistrer ici et le réajouter en un tap."
            />
          ) : (
            <ul className="space-y-2">
              {favs.map((f) => {
                const m = sumMacros(f.items);
                return (
                  <li key={f.id} className="flex items-center gap-2 rounded-2xl border border-line bg-surface p-2 pl-4">
                    <div className="min-w-0 flex-1 py-1">
                      <div className="truncate font-medium">{f.name}</div>
                      <div className="flex items-center gap-2">
                        <span className="num text-xs font-semibold text-kcal">{fmtInt(m.kcal)} kcal</span>
                        <MacroLine m={m} />
                      </div>
                      {f.items.length > 1 && <div className="truncate text-[11px] text-faint">{f.items.map((i) => i.name).join(' · ')}</div>}
                    </div>
                    <IconButton label="Modifier le favori" className="h-10 w-10 text-faint" onClick={() => setEditFav(f)}>
                      <Pencil className="h-4 w-4" />
                    </IconButton>
                    <button
                      aria-label={`Ajouter ${f.name}`}
                      onClick={() => addFavorite(f)}
                      className="press grid h-12 w-12 place-items-center rounded-xl bg-kcal text-black"
                    >
                      <Plus className="h-6 w-6" strokeWidth={2.5} />
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}

        {tab === 'recent' &&
          ((data?.recents.length ?? 0) === 0 ? (
            <Empty icon={<History className="h-8 w-8" />} title="Aucun aliment récent" text="Tes derniers aliments saisis apparaîtront ici." />
          ) : (
            <ul className="space-y-2">
              {data!.recents.map((e) => {
                const m = macrosOf(e);
                return (
                  <li key={e.id}>
                    <button
                      className="press flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left"
                      onClick={() => {
                        setRecent(e);
                        setRecentQty(e.qty);
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{e.name}</div>
                        <div className="flex items-center gap-2">
                          <span className="num text-xs text-faint">
                            {fmtInt(e.qty)} {e.unit}
                          </span>
                          <MacroLine m={m} />
                        </div>
                      </div>
                      <span className="num text-sm font-semibold">{fmtInt(m.kcal)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ))}
      </div>

      {/* Ré-ajout d'un aliment récent avec quantité */}
      <Sheet
        open={!!recent}
        onClose={() => setRecent(null)}
        title={recent?.name}
        footer={
          recent && (
            <Button
              variant="accent"
              full
              size="lg"
              onClick={async () => {
                const d = { ...entryToDraft(recent), qty: recentQty ?? recent.qty };
                await addDrafts(target.date, target.meal, [d], 'favorite');
                haptic.success();
                app.bump();
                app.toast(`+${fmtInt(macrosOf(d).kcal)} kcal · ${d.name}`, { tone: 'success' });
                setRecent(null);
              }}
            >
              Ajouter · {MEAL_LABEL[target.meal]}
            </Button>
          )
        }
      >
        {recent && (
          <div className="space-y-3 pb-2">
            <NumberField label="Quantité" value={recentQty} onChange={setRecentQty} suffix={recent.unit} decimals={0} />
            <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-3">
              <span className="num text-lg font-bold text-kcal">
                {fmtInt(macrosOf({ ...recent, qty: recentQty ?? 0 }).kcal)} kcal
              </span>
              <MacroLine m={macrosOf({ ...recent, qty: recentQty ?? 0 })} className="text-sm" />
            </div>
          </div>
        )}
      </Sheet>

      {/* Édition d'un favori */}
      <Sheet
        open={!!editFav}
        onClose={() => setEditFav(null)}
        title="Modifier le favori"
        tall
        footer={
          editFav && (
            <div className="flex gap-2">
              <IconButton
                label="Supprimer le favori"
                className="h-12 w-12 shrink-0 rounded-2xl bg-danger/15 text-danger"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: `Supprimer « ${editFav.name} » ?`,
                    message: 'Les repas déjà enregistrés ne sont pas modifiés.',
                    confirmLabel: 'Supprimer le favori',
                    danger: true,
                  });
                  if (!ok) return;
                  await deleteFavorite(editFav.id);
                  app.bump();
                  setEditFav(null);
                }}
              >
                <Trash2 className="h-5 w-5" />
              </IconButton>
              <Button
                variant="primary"
                full
                onClick={async () => {
                  await updateFavorite(editFav);
                  haptic.success();
                  app.bump();
                  setEditFav(null);
                }}
              >
                Enregistrer le favori
              </Button>
            </div>
          )
        }
      >
        {editFav && (
          <div className="space-y-4">
            <TextField label="Nom" value={editFav.name} onChange={(name) => setEditFav({ ...editFav, name })} />
            <DraftEditor drafts={editFav.items} onChange={(items) => setEditFav({ ...editFav, items })} />
          </div>
        )}
      </Sheet>
    </Screen>
  );
}
