import type { Goal, Lifestyle, Settings, Sex, TrainingFocus } from '../types';
import { computeNeeds, FOCUS_LABEL, GOAL_LABEL, LIFESTYLE, profileFromSettings } from '../lib/needs';
import { fmtInt, fmt1 } from '../lib/format';
import { haptic } from '../lib/haptics';
import { Card, Chip, Label, NumberField, TextField, Toggle, cx } from './ui';

export type ProfileDraft = Pick<
  Settings,
  | 'profileName'
  | 'sex'
  | 'age'
  | 'heightCm'
  | 'weightKg'
  | 'targetWeightKg'
  | 'lifestyle'
  | 'goal'
  | 'deficitPct'
  | 'trainingFocus'
  | 'strengthPerWeek'
  | 'cardioPerWeek'
  | 'creatineEnabled'
  | 'cardioEatBackPct'
>;

export function pickProfile(s: Settings): ProfileDraft {
  return {
    profileName: s.profileName,
    sex: s.sex,
    age: s.age,
    heightCm: s.heightCm,
    weightKg: s.weightKg,
    targetWeightKg: s.targetWeightKg,
    lifestyle: s.lifestyle,
    goal: s.goal,
    deficitPct: s.deficitPct,
    trainingFocus: s.trainingFocus,
    strengthPerWeek: s.strengthPerWeek,
    cardioPerWeek: s.cardioPerWeek,
    creatineEnabled: s.creatineEnabled,
    cardioEatBackPct: s.cardioEatBackPct,
  };
}

type Patch = (p: Partial<ProfileDraft>) => void;

/** Identité : prénom, sexe, âge, taille, poids, poids visé. */
export function IdentityFields({ v, onChange }: { v: ProfileDraft; onChange: Patch }) {
  return (
    <div className="space-y-4">
      <TextField label="Prénom" value={v.profileName} onChange={(profileName) => onChange({ profileName })} placeholder="Ex. Loélia" />
      <div>
        <Label>Sexe (pour le calcul du métabolisme)</Label>
        <div className="flex gap-2">
          {(['female', 'male'] as Sex[]).map((s) => (
            <Chip key={s} active={v.sex === s} onClick={() => onChange({ sex: s })}>
              {s === 'female' ? 'Femme' : 'Homme'}
            </Chip>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <NumberField label="Âge" value={v.age} onChange={(age) => onChange({ age })} suffix="ans" integer min={12} max={99} />
        <NumberField label="Taille" value={v.heightCm} onChange={(heightCm) => onChange({ heightCm })} suffix="cm" integer min={120} max={230} />
        <NumberField label="Poids" value={v.weightKg} onChange={(weightKg) => onChange({ weightKg })} suffix="kg" />
      </div>
      <NumberField
        label="Poids visé (optionnel)"
        value={v.targetWeightKg}
        onChange={(targetWeightKg) => onChange({ targetWeightKg })}
        suffix="kg"
        placeholder="ex. 63"
      />
    </div>
  );
}

/** Activité, sport, objectif et habitudes. */
export function ActivityFields({ v, onChange }: { v: ProfileDraft; onChange: Patch }) {
  return (
    <div className="space-y-5">
      <div>
        <Label>Activité en dehors du sport</Label>
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(LIFESTYLE) as Lifestyle[]).map((l) => (
            <button
              key={l}
              onClick={() => {
                haptic.select();
                onChange({ lifestyle: l });
              }}
              className={cx(
                'press rounded-2xl border p-3 text-left',
                v.lifestyle === l ? 'border-ink bg-surface-3' : 'border-line bg-surface',
              )}
            >
              <div className="text-sm font-semibold">{LIFESTYLE[l].label}</div>
              <div className="text-[11px] leading-snug text-muted">{LIFESTYLE[l].hint}</div>
            </button>
          ))}
        </div>
      </div>

      <div>
        <Label>Sport pratiqué</Label>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(FOCUS_LABEL) as TrainingFocus[]).map((f) => (
            <Chip key={f} active={v.trainingFocus === f} onClick={() => onChange({ trainingFocus: f })}>
              {FOCUS_LABEL[f]}
            </Chip>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {v.trainingFocus !== 'cardio' && (
            <NumberField
              label="Séances muscu / sem."
              value={v.strengthPerWeek}
              onChange={(n) => onChange({ strengthPerWeek: n ?? 0 })}
              integer
              min={0}
              max={14}
            />
          )}
          {v.trainingFocus !== 'strength' && (
            <NumberField
              label="Séances cardio / sem."
              value={v.cardioPerWeek}
              onChange={(n) => onChange({ cardioPerWeek: n ?? 0 })}
              integer
              min={0}
              max={14}
            />
          )}
        </div>
        {v.trainingFocus !== 'strength' && (
          <div className="mt-3">
            <Label>Calories du cardio ajoutées au budget du jour</Label>
            <div className="flex gap-2">
              {[0, 50, 100].map((p) => (
                <Chip key={p} active={v.cardioEatBackPct === p} onClick={() => onChange({ cardioEatBackPct: p })}>
                  {p === 0 ? 'Aucune' : `${p} %`}
                </Chip>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-muted">
              50 % recommandé : tapis et montres surestiment souvent la dépense.
            </p>
          </div>
        )}
      </div>

      <div>
        <Label>Objectif</Label>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(GOAL_LABEL) as Goal[]).map((g) => (
            <Chip key={g} active={v.goal === g} onClick={() => onChange({ goal: g })}>
              {GOAL_LABEL[g]}
            </Chip>
          ))}
        </div>
        {v.goal === 'cut' && (
          <div className="mt-3">
            <Label>Intensité du déficit</Label>
            <div className="flex flex-wrap gap-2">
              {[
                { p: 15, l: 'Douce (−15 %)' },
                { p: 20, l: 'Standard (−20 %)' },
                { p: 25, l: 'Rapide (−25 %)' },
              ].map((o) => (
                <Chip key={o.p} active={v.deficitPct === o.p} onClick={() => onChange({ deficitPct: o.p })}>
                  {o.l}
                </Chip>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-line px-4">
        <Toggle
          checked={v.creatineEnabled}
          onChange={(creatineEnabled) => onChange({ creatineEnabled })}
          label="Je prends de la créatine"
          hint="Affiche la case du jour, la série et le rappel."
        />
      </div>
    </div>
  );
}

/** Aperçu des objectifs calculés. Renvoie null si le profil est incomplet. */
export function NeedsPreview({ v, settings }: { v: ProfileDraft; settings: Settings }) {
  const p = profileFromSettings({ ...settings, ...v });
  if (!p) {
    return (
      <Card>
        <p className="text-sm text-muted">Renseigne sexe, âge, taille et poids pour calculer tes besoins.</p>
      </Card>
    );
  }
  const n = computeNeeds(p);
  return (
    <Card className="hero-glow border-line-strong">
      <div className="grid grid-cols-4 gap-2 text-center">
        <Stat v={fmtInt(n.kcal)} l="kcal" c="var(--color-kcal)" />
        <Stat v={`${n.protein}`} l="prot. g" c="var(--color-protein)" />
        <Stat v={`${n.carbs}`} l="gluc. g" c="var(--color-carbs)" />
        <Stat v={`${n.fat}`} l="lip. g" c="var(--color-fat)" />
      </div>
      <div className="num mt-2 text-center text-xs text-muted">Eau {fmt1(n.waterMl / 1000)} L / jour</div>
      <ul className="mt-3 space-y-1 border-t border-line pt-3">
        {n.lines.map((l) => (
          <li key={l} className="text-xs leading-relaxed text-muted">
            • {l}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Stat({ v, l, c }: { v: string; l: string; c: string }) {
  return (
    <div>
      <div className="num text-xl font-bold" style={{ color: c }}>
        {v}
      </div>
      <div className="text-[10px] text-muted">{l}</div>
    </div>
  );
}
