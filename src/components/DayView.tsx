import { useState } from 'react';
import { Cookie, Moon, Sun, Sunrise, Camera, Copy, Droplets, History, MoreHorizontal, PenLine, Plus, ScanBarcode, Star, Tag, type LucideIcon } from 'lucide-react';
import type { FoodEntry, MealSlot } from '../types';
import { MEAL_LABEL, MEAL_ORDER, entryToDraft, macrosOf, sumMacros } from '../lib/nutrition';
import { fmtInt } from '../lib/format';
import { addDays, relativeDayLabel } from '../lib/dates';
import { copyEntries, getEntries } from '../db/food';
import { useQuery } from '../hooks/useQuery';
import { app, useApp } from '../store/app';
import { haptic } from '../lib/haptics';
import { ACCENT, Card, IconBadge, IconButton, cx } from './ui';
import { MacroLine } from './food';
import { EntryEditSheet, FavoriteSheet } from './entry';
import { DatePickerSheet } from './DatePickerSheet';
import { Sheet } from './Sheet';

const SOURCE_ICON: Partial<Record<string, LucideIcon>> = {
  photo: Camera,
  barcode: ScanBarcode,
  label: Tag,
  text: PenLine,
  favorite: Star,
};

const MEAL_STYLE: Record<MealSlot, { color: string; Icon: LucideIcon }> = {
  breakfast: { color: ACCENT.amber, Icon: Sunrise },
  lunch: { color: ACCENT.teal, Icon: Sun },
  snack: { color: ACCENT.pink, Icon: Cookie },
  dinner: { color: ACCENT.indigo, Icon: Moon },
};

function SourceIcon({ source }: { source: string }) {
  const Icon = SOURCE_ICON[source];
  return Icon ? <Icon className="h-3 w-3 shrink-0 text-faint" /> : null;
}

/** Liste des repas d'une journée, éditable (sert à l'accueil et au journal). */
export function DayView({ date, entries }: { date: string; entries: FoodEntry[] }) {
  const openAdd = useApp((s) => s.openAdd);
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [mealMenu, setMealMenu] = useState<MealSlot | null>(null);
  const [copyMeal, setCopyMeal] = useState<MealSlot | 'day' | null>(null);
  const [favMeal, setFavMeal] = useState<MealSlot | null>(null);

  const byMeal = (m: MealSlot) => entries.filter((e) => e.meal === m);
  // « Comme hier » : repas de la veille réutilisable en 1 tap sur un créneau vide
  const { data: yesterday } = useQuery(() => getEntries(addDays(date, -1)), [date]);

  return (
    <div className="space-y-3">
      {MEAL_ORDER.map((meal) => {
        const list = byMeal(meal);
        const tot = sumMacros(list);
        return (
          <Card key={meal} className="p-0" tint={list.length ? MEAL_STYLE[meal].color : undefined}>
            <div className="flex items-center gap-3 px-4 pt-3 pb-2">
              {(() => {
                const { color, Icon } = MEAL_STYLE[meal];
                return (
                  <IconBadge color={color}>
                    <Icon className="h-[18px] w-[18px]" />
                  </IconBadge>
                );
              })()}
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold">{MEAL_LABEL[meal]}</div>
                {list.length > 0 && (
                  <div className="num text-xs text-muted">
                    {fmtInt(tot.kcal)} kcal · P {fmtInt(tot.protein)} g
                  </div>
                )}
              </div>
              {list.length > 0 && (
                <IconButton label={`Options ${MEAL_LABEL[meal]}`} className="h-10 w-10 text-muted" onClick={() => setMealMenu(meal)}>
                  <MoreHorizontal className="h-5 w-5" />
                </IconButton>
              )}
              <IconButton
                label={`Ajouter au ${MEAL_LABEL[meal]}`}
                className="h-10 w-10 bg-surface-2"
                onClick={() => openAdd({ date, meal })}
              >
                <Plus className="h-5 w-5" />
              </IconButton>
            </div>
            {list.length === 0 && (yesterday?.some((e) => e.meal === meal) ?? false) && (
              <div className="px-4 pb-3">
                <button
                  className="press flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-3 py-1.5 text-xs font-medium text-muted"
                  onClick={async () => {
                    const y = yesterday!.filter((e) => e.meal === meal);
                    await copyEntries(y, date, meal);
                    haptic.success();
                    app.bump();
                    app.toast(`${MEAL_LABEL[meal]} d'hier recopié (+${fmtInt(sumMacros(y).kcal)} kcal)`, { tone: 'success' });
                  }}
                >
                  <History className="h-3.5 w-3.5" />
                  Comme hier · {fmtInt(sumMacros(yesterday!.filter((e) => e.meal === meal)).kcal)} kcal
                </button>
              </div>
            )}
            {list.length > 0 && (
              <ul className="border-t border-line">
                {list.map((e) => {
                  const m = macrosOf(e);
                  return (
                    <li key={e.id}>
                      <button
                        className="press flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2"
                        onClick={() => {
                          haptic.tap();
                          setEditing(e);
                        }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className={cx('flex items-center gap-1.5 truncate text-[14px]', e.hidden ? 'text-carbs' : '')}>
                            {e.hidden ? <Droplets className="h-3.5 w-3.5 shrink-0" /> : null}
                            <span className="truncate">{e.name}</span>
                            <SourceIcon source={e.source} />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="num text-xs text-faint">
                              {fmtInt(e.qty)} {e.unit}
                            </span>
                            <MacroLine m={m} />
                          </div>
                        </div>
                        <span className="num shrink-0 text-sm font-semibold">{fmtInt(m.kcal)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        );
      })}

      {entries.length > 0 && (
        <button
          onClick={() => setCopyMeal('day')}
          className="press flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-3 text-sm font-medium text-muted"
        >
          <Copy className="h-4 w-4" /> Dupliquer toute la journée vers…
        </button>
      )}

      <EntryEditSheet entry={editing} onClose={() => setEditing(null)} />

      <Sheet open={!!mealMenu} onClose={() => setMealMenu(null)} title={mealMenu ? MEAL_LABEL[mealMenu] : ''}>
        <div className="space-y-2 pb-2">
          <button
            className="press flex w-full items-center gap-3 rounded-2xl bg-surface-2 p-4 text-left"
            onClick={() => {
              setCopyMeal(mealMenu);
              setMealMenu(null);
            }}
          >
            <Copy className="h-5 w-5 text-plan" />
            <div>
              <div className="font-semibold">Copier ce repas vers…</div>
              <div className="text-xs text-muted">Aujourd'hui, demain ou n'importe quelle date</div>
            </div>
          </button>
          <button
            className="press flex w-full items-center gap-3 rounded-2xl bg-surface-2 p-4 text-left"
            onClick={() => {
              setFavMeal(mealMenu);
              setMealMenu(null);
            }}
          >
            <Star className="h-5 w-5 text-carbs" />
            <div>
              <div className="font-semibold">Enregistrer le repas en favori</div>
              <div className="text-xs text-muted">Réajoutable en 1 tap</div>
            </div>
          </button>
        </div>
      </Sheet>

      <DatePickerSheet
        open={copyMeal != null}
        title={copyMeal === 'day' ? 'Dupliquer la journée vers…' : 'Copier le repas vers…'}
        initial={date}
        confirmLabel={(l) => `Copier vers ${l}`}
        onClose={() => setCopyMeal(null)}
        onPick={async (d) => {
          const list = copyMeal === 'day' ? entries : byMeal(copyMeal as MealSlot);
          const n = await copyEntries(list, d);
          setCopyMeal(null);
          haptic.success();
          app.bump();
          app.toast(`${n} aliment${n > 1 ? 's' : ''} copié${n > 1 ? 's' : ''} vers ${relativeDayLabel(d).toLowerCase()}`, {
            tone: 'success',
          });
        }}
      />

      <FavoriteSheet
        open={favMeal != null}
        drafts={favMeal ? byMeal(favMeal).map(entryToDraft) : []}
        defaultName={favMeal ? `${MEAL_LABEL[favMeal]} type` : ''}
        onClose={() => setFavMeal(null)}
      />
    </div>
  );
}
