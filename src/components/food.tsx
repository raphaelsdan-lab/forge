import { useState } from 'react';
import { CalendarDays, ChevronDown, Droplets, Mic, Plus, Star, Trash2 } from 'lucide-react';
import type { FoodDraft, Macros, MealSlot } from '../types';
import { MEAL_LABEL, MEAL_ORDER, macrosOf, makeDraft, sumMacros, energyMismatch } from '../lib/nutrition';
import { fmtG, fmtInt } from '../lib/format';
import { haptic } from '../lib/haptics';
import { relativeDayLabel } from '../lib/dates';
import { dictate } from '../lib/speech';
import { errorMessage, isUserCancel } from '../lib/platform';
import { app, type AddTarget } from '../store/app';
import { Button, Chip, cx, IconButton, NumberField, Spinner } from './ui';
import { DatePickerSheet } from './DatePickerSheet';

// ─── Affichages compacts ────────────────────────────────────────────────────

export function MacroLine({ m, className }: { m: Macros; className?: string }) {
  return (
    <span className={cx('num text-xs text-muted', className)}>
      <span className="text-protein">P {fmtG(m.protein)}</span> · <span className="text-carbs">G {fmtG(m.carbs)}</span> ·{' '}
      <span className="text-fat">L {fmtG(m.fat)}</span>
    </span>
  );
}

export function TotalsBar({ m, label = 'Total' }: { m: Macros; label?: string }) {
  return (
    <div className="grid grid-cols-4 gap-2 rounded-2xl border border-line bg-surface p-3 text-center">
      <div>
        <div className="num text-lg font-bold text-kcal">{fmtInt(m.kcal)}</div>
        <div className="text-[11px] text-muted">{label} kcal</div>
      </div>
      <div>
        <div className="num text-lg font-bold text-protein">{fmtG(m.protein)}</div>
        <div className="text-[11px] text-muted">Prot. g</div>
      </div>
      <div>
        <div className="num text-lg font-bold text-carbs">{fmtG(m.carbs)}</div>
        <div className="text-[11px] text-muted">Gluc. g</div>
      </div>
      <div>
        <div className="num text-lg font-bold text-fat">{fmtG(m.fat)}</div>
        <div className="text-[11px] text-muted">Lip. g</div>
      </div>
    </div>
  );
}

// ─── Choix date + repas ─────────────────────────────────────────────────────

export function TargetBar({ target, onChange }: { target: AddTarget; onChange: (t: AddTarget) => void }) {
  const [pick, setPick] = useState(false);
  return (
    <div className="-mx-4 border-b border-line bg-bg px-4 py-3">
      <div className="no-scrollbar flex gap-2 overflow-x-auto">
        <Chip active onClick={() => setPick(true)}>
          <span className="flex items-center gap-1.5">
            <CalendarDays className="h-4 w-4" />
            {relativeDayLabel(target.date)}
          </span>
        </Chip>
        {MEAL_ORDER.map((m) => (
          <Chip key={m} active={target.meal === m} onClick={() => onChange({ ...target, meal: m })}>
            {MEAL_LABEL[m]}
          </Chip>
        ))}
      </div>
      <DatePickerSheet
        open={pick}
        title="Ajouter pour quel jour ?"
        initial={target.date}
        confirmLabel={(l) => `Choisir : ${l}`}
        onClose={() => setPick(false)}
        onPick={(d) => {
          setPick(false);
          onChange({ ...target, date: d });
        }}
      />
    </div>
  );
}

export function MealSelect({ value, onChange }: { value: MealSlot; onChange: (m: MealSlot) => void }) {
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto">
      {MEAL_ORDER.map((m) => (
        <Chip key={m} active={value === m} onClick={() => onChange(m)}>
          {MEAL_LABEL[m]}
        </Chip>
      ))}
    </div>
  );
}

// ─── Dictée ─────────────────────────────────────────────────────────────────

export function MicButton({ onText, prompt }: { onText: (t: string) => void; prompt?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <IconButton
      label="Dicter"
      className="h-9 w-9 bg-surface-3"
      onClick={async () => {
        setBusy(true);
        try {
          const t = await dictate(prompt);
          if (t) {
            haptic.success();
            onText(t);
          }
        } catch (e) {
          if (!isUserCancel(e)) app.toast(errorMessage(e), { tone: 'error' });
        } finally {
          setBusy(false);
        }
      }}
    >
      {busy ? <Spinner className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
    </IconButton>
  );
}

// ─── Éditeur de lignes (résultat IA / favoris / scan) ───────────────────────

function DraftRow({
  d,
  onChange,
  onRemove,
}: {
  d: FoodDraft;
  onChange: (d: FoodDraft) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const m = macrosOf(d);
  const suspicious = energyMismatch(d) > 0.2;
  return (
    <div
      className={cx(
        'rounded-2xl border p-3',
        d.hidden ? 'border-carbs/30 bg-carbs/5' : 'border-line bg-surface',
      )}
    >
      {d.hidden && (
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-carbs">
          <Droplets className="h-3.5 w-3.5" /> Matières grasses & sauces cachées
        </div>
      )}
      <div className="flex items-start gap-2">
        <input
          value={d.name}
          onChange={(e) => onChange({ ...d, name: e.target.value })}
          className="min-w-0 flex-1 rounded-xl bg-transparent px-1 py-2 text-[15px] font-medium outline-none focus:bg-surface-2"
        />
        <NumberField
          compact
          className="w-28 shrink-0"
          value={d.qty}
          suffix={d.unit}
          decimals={0}
          min={0}
          onChange={(v) => onChange({ ...d, qty: v ?? 0 })}
        />
        <IconButton label="Supprimer la ligne" className="h-11 w-9 text-faint" onClick={onRemove}>
          <Trash2 className="h-4 w-4" />
        </IconButton>
      </div>
      <button
        onClick={() => setOpen((o) => !o)}
        className="press mt-1 flex w-full items-center gap-2 px-1 text-left"
      >
        <span className="num text-sm font-semibold text-kcal">{fmtInt(m.kcal)} kcal</span>
        <MacroLine m={m} />
        {d.confidence != null && d.confidence < 0.5 && (
          <span className="rounded-full bg-off/15 px-2 py-0.5 text-[10px] font-semibold text-off">à vérifier</span>
        )}
        <ChevronDown className={cx('ml-auto h-4 w-4 text-faint transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-3 animate-fade-in">
          <div className="mb-2 text-xs text-muted">Valeurs pour 100 {d.unit}</div>
          <div className="grid grid-cols-4 gap-2">
            <NumberField compact label="kcal" value={d.kcal100} decimals={0} onChange={(v) => onChange({ ...d, kcal100: v ?? 0 })} />
            <NumberField compact label="Prot." value={d.p100} onChange={(v) => onChange({ ...d, p100: v ?? 0 })} />
            <NumberField compact label="Gluc." value={d.c100} onChange={(v) => onChange({ ...d, c100: v ?? 0 })} />
            <NumberField compact label="Lip." value={d.f100} onChange={(v) => onChange({ ...d, f100: v ?? 0 })} />
          </div>
          <div className="mt-2 flex gap-2">
            <Chip active={d.unit === 'g'} onClick={() => onChange({ ...d, unit: 'g' })}>
              grammes
            </Chip>
            <Chip active={d.unit === 'ml'} onClick={() => onChange({ ...d, unit: 'ml' })}>
              millilitres
            </Chip>
          </div>
          {suspicious && (
            <p className="mt-2 text-xs text-off">
              Les kcal ne collent pas aux macros (4/4/9). Vérifie les valeurs.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function DraftEditor({ drafts, onChange }: { drafts: FoodDraft[]; onChange: (d: FoodDraft[]) => void }) {
  return (
    <div className="space-y-2">
      {drafts.map((d, i) => (
        <DraftRow
          key={d.key}
          d={d}
          onChange={(nd) => onChange(drafts.map((x, j) => (j === i ? nd : x)))}
          onRemove={() => {
            haptic.tap();
            onChange(drafts.filter((_, j) => j !== i));
          }}
        />
      ))}
      <Button
        full
        variant="ghost"
        icon={<Plus className="h-4 w-4" />}
        className="border border-dashed border-line text-muted"
        onClick={() => onChange([...drafts, makeDraft({ name: 'Nouvel aliment', qty: 100 })])}
      >
        Ajouter une ligne
      </Button>
    </div>
  );
}

/** Pied d'écran commun : total + favori + validation. */
export function SaveFooter({
  drafts,
  target,
  onSave,
  onFavorite,
  saving,
}: {
  drafts: FoodDraft[];
  target: AddTarget;
  onSave: () => void;
  onFavorite?: () => void;
  saving?: boolean;
}) {
  const total = sumMacros(drafts);
  return (
    <div className="space-y-3">
      <TotalsBar m={total} />
      <div className="flex gap-2">
        {onFavorite && (
          <IconButton label="Enregistrer en favori" className="h-14 w-14 shrink-0 rounded-2xl border border-line bg-surface-2" onClick={onFavorite}>
            <Star className="h-5 w-5 text-carbs" />
          </IconButton>
        )}
        <Button variant="accent" size="lg" full loading={saving} disabled={!drafts.some((d) => d.qty > 0)} onClick={onSave}>
          Ajouter · {MEAL_LABEL[target.meal]}
        </Button>
      </div>
    </div>
  );
}
