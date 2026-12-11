import { useMemo, useState } from 'react';
import type { FoodDraft, QtyUnit } from '../../types';
import type { AddTarget } from '../../store/app';
import { makeDraft, per100From, atwater } from '../../lib/nutrition';
import { fmtInt } from '../../lib/format';
import { Chip, NumberField, Screen, Segmented, TextField } from '../../components/ui';
import { SaveFooter, TargetBar } from '../../components/food';
import { FavoriteSheet } from '../../components/entry';
import { saveDraftsAndClose } from '../../services/foodActions';

type Basis = 'per100' | 'portion';

export function AddManual({ target: initial }: { target: AddTarget }) {
  const [target, setTarget] = useState(initial);
  const [name, setName] = useState('');
  const [qty, setQty] = useState<number | null>(100);
  const [unit, setUnit] = useState<QtyUnit>('g');
  const [basis, setBasis] = useState<Basis>('per100');
  const [kcal, setKcal] = useState<number | null>(null);
  const [p, setP] = useState<number | null>(null);
  const [c, setC] = useState<number | null>(null);
  const [f, setF] = useState<number | null>(null);
  const [fav, setFav] = useState(false);
  const [saving, setSaving] = useState(false);

  const draft: FoodDraft = useMemo(() => {
    const q = qty ?? 0;
    const macros = {
      kcal: kcal ?? atwater(p ?? 0, c ?? 0, f ?? 0),
      protein: p ?? 0,
      carbs: c ?? 0,
      fat: f ?? 0,
    };
    const per100 =
      basis === 'per100'
        ? { kcal100: macros.kcal, p100: macros.protein, c100: macros.carbs, f100: macros.fat }
        : per100From(macros, q);
    return makeDraft({ name: name || 'Aliment', qty: q, unit, ...per100 });
  }, [name, qty, unit, basis, kcal, p, c, f]);

  const estimated = kcal == null && (p ?? 0) + (c ?? 0) + (f ?? 0) > 0;

  return (
    <Screen
      title="Saisie manuelle"
      footer={
        <SaveFooter
          drafts={name.trim() && (qty ?? 0) > 0 ? [draft] : []}
          target={target}
          saving={saving}
          onFavorite={() => setFav(true)}
          onSave={async () => {
            setSaving(true);
            await saveDraftsAndClose(target, [draft], 'manual');
            setSaving(false);
          }}
        />
      }
    >
      <TargetBar target={target} onChange={setTarget} />
      <div className="space-y-4 pt-4">
        <TextField label="Aliment" value={name} onChange={setName} placeholder="Ex. Whey isolate vanille" autoFocus />
        <div className="grid grid-cols-[1fr_auto] items-end gap-3">
          <NumberField label="Quantité" value={qty} onChange={setQty} suffix={unit} decimals={0} />
          <div className="flex gap-2 pb-1.5">
            <Chip active={unit === 'g'} onClick={() => setUnit('g')}>
              g
            </Chip>
            <Chip active={unit === 'ml'} onClick={() => setUnit('ml')}>
              ml
            </Chip>
          </div>
        </div>
        <Segmented
          value={basis}
          onChange={setBasis}
          options={[
            { value: 'per100', label: `Valeurs pour 100 ${unit}` },
            { value: 'portion', label: 'Pour cette quantité' },
          ]}
        />
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Calories" value={kcal} onChange={setKcal} suffix="kcal" decimals={0} placeholder={estimated ? fmtInt(atwater(p ?? 0, c ?? 0, f ?? 0)) : '0'} />
          <NumberField label="Protéines" value={p} onChange={setP} suffix="g" />
          <NumberField label="Glucides" value={c} onChange={setC} suffix="g" />
          <NumberField label="Lipides" value={f} onChange={setF} suffix="g" />
        </div>
        {estimated && <p className="text-xs text-muted">Calories laissées vides : calculées à partir des macros (4/4/9).</p>}
      </div>
      <FavoriteSheet open={fav} drafts={[draft]} defaultName={name} onClose={() => setFav(false)} />
    </Screen>
  );
}
