import { useState } from 'react';
import { BedDouble, Dumbbell, Flag, Lightbulb, Pill, Salad, Scale, Sparkles, ThumbsUp, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getHabitsRange, getTotalsRange } from '../../db/food';
import { getSleepRange, getWeights } from '../../db/body';
import { getSetsSince } from '../../db/training';
import { getCardioRange } from '../../db/cardio';
import { refreshRecovery } from '../../services/recovery';
import { AREA_LABEL, buildInsights, quoteFor, weightGoalLine, weightProjection, type Area, type Insight } from '../../lib/coach';
import { addDays } from '../../lib/dates';
import { fmt1 } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { ACCENT, Button, Card, Chip, IconBadge, NumberField, Screen, SectionTitle, Segmented, Spinner, cx, tintStyle } from '../../components/ui';

const AREA_COLOR: Record<Area, string> = {
  nutrition: ACCENT.mint,
  sleep: ACCENT.indigo,
  training: ACCENT.coral,
  body: ACCENT.sky,
  habits: ACCENT.amber,
};

const AREA_ICON: Record<Area, LucideIcon> = {
  nutrition: Salad,
  sleep: BedDouble,
  training: Dumbbell,
  body: Scale,
  habits: Pill,
};

/** Fiches conseils « de fond » par thème (toujours valables en sèche). */
const GUIDES: Record<Area, { t: string; d: string }[]> = {
  nutrition: [
    { t: 'Protéines à chaque repas', d: '30 à 40 g par repas, répartis sur 3–4 prises : la synthèse musculaire est meilleure qu’avec une grosse dose unique.' },
    { t: 'Volume, pas calories', d: 'Légumes, soupes, fruits entiers : beaucoup de volume pour peu de calories, idéal contre la faim en déficit.' },
    { t: 'Les calories liquides et cachées', d: 'Huile (90 kcal la cuillère), sauces, jus, alcool : ce sont elles qui font stagner. Pèse l’huile au moins une semaine.' },
    { t: 'Un repas « plaisir » prévu', d: 'Prévu et saisi à l’avance (planification dans le Journal), il ne fait pas dérailler la semaine.' },
  ],
  sleep: [
    { t: 'Horaires fixes', d: 'Même heure de lever 7 j/7 (±30 min) : c’est le réglage n°1 de l’horloge interne.' },
    { t: 'Chambre fraîche et noire', d: '18–19 °C, occultation totale, téléphone hors de portée.' },
    { t: 'Caféine avant 14 h', d: 'Sa demi-vie est de 5 à 6 h : un café à 17 h agit encore à minuit.' },
    { t: 'Dîner 2–3 h avant le coucher', d: 'Un estomac plein ou de l’alcool réduisent le sommeil profond, même si on s’endort vite.' },
  ],
  training: [
    { t: 'Garde les charges lourdes', d: 'En sèche, baisse le volume (séries) si besoin, mais pas l’intensité : c’est elle qui protège le muscle.' },
    { t: 'RIR 1 à 3', d: 'Arrête la plupart des séries à 1–3 répétitions de l’échec : efficace sans épuiser la récupération.' },
    { t: 'Chaque muscle 2×/semaine', d: 'Deux stimulations hebdomadaires suffisent à maintenir la masse musculaire en déficit.' },
    { t: 'Écoute la jauge de récupération', d: 'Un muscle sous 70 % : privilégie un autre groupe ou une séance technique.' },
  ],
  body: [
    { t: 'La tendance, pas la pesée', d: 'L’eau fait varier le poids de ±1 kg d’un jour à l’autre. Seule la moyenne sur 7 jours compte.' },
    { t: '0,5 à 1 % par semaine', d: 'Au-delà, la perte de muscle augmente ; en deçà, la sèche s’éternise et use la motivation.' },
    { t: 'Photos toutes les 2 semaines', d: 'Même lumière, même heure, même pose : elles montrent ce que la balance ne voit pas.' },
  ],
  habits: [
    { t: 'Créatine tous les jours', d: '3 à 5 g, à n’importe quelle heure, même les jours de repos : elle agit par saturation.' },
    { t: 'Pas quotidiens', d: '8 000 à 10 000 pas : la dépense « invisible » qui fait souvent la différence en fin de sèche.' },
    { t: 'Hydratation régulière', d: 'Un verre à chaque repas et pendant la séance ; une urine claire est le meilleur indicateur.' },
  ],
};

const LEVEL_STYLE: Record<Insight['level'], { icon: LucideIcon; color: string; label: string }> = {
  warn: { icon: TriangleAlert, color: 'var(--color-off)', label: 'Priorité' },
  tip: { icon: Lightbulb, color: 'var(--color-carbs)', label: 'Piste' },
  win: { icon: ThumbsUp, color: 'var(--color-ok)', label: 'Point fort' },
};

export function Coach() {
  const settings = useApp((s) => s.settings);
  const today = useApp((s) => s.today);
  const update = useApp((s) => s.updateSettings);
  const [tab, setTab] = useState<'pistes' | 'conseils'>('pistes');
  const [area, setArea] = useState<Area>('nutrition');
  const [target, setTarget] = useState<number | null>(settings.targetWeightKg);

  const { data } = useQuery(async () => {
    const [totals, sleeps, weights, habits, sets, recovery, cardio] = await Promise.all([
      getTotalsRange(addDays(today, -30), today),
      getSleepRange(addDays(today, -30), today),
      getWeights(addDays(today, -60), today),
      getHabitsRange(addDays(today, -14), today),
      getSetsSince(Date.now() - 45 * 86_400_000),
      refreshRecovery(settings),
      getCardioRange(addDays(today, -14), today),
    ]);
    const insights = buildInsights({ today, settings, totals, sleeps, weights, habits, sets, recovery, cardio });
    const proj = weightProjection(weights, today, settings.targetWeightKg);
    return { insights, proj };
  }, [today, settings.targetWeightKg, settings.proteinGoal, settings.kcalGoal]);

  const goalLine = weightGoalLine(data?.proj ?? null, settings.targetWeightKg);

  return (
    <Screen title="Coach">
      <div className="stagger space-y-4 pt-4">
        <Card className="hero-glow border-line-strong">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-kcal" />
            <p className="text-[15px] leading-relaxed font-medium">{quoteFor(today)}</p>
          </div>
        </Card>

        {/* ── Objectif de poids & projection ── */}
        <Card>
          <div className="mb-3 flex items-center gap-2 font-semibold">
            <Flag className="h-5 w-5 text-protein" /> Objectif de poids
          </div>
          <div className="flex items-end gap-3">
            <NumberField className="flex-1" label="Poids visé" value={target} onChange={setTarget} suffix="kg" placeholder="ex. 72" />
            <Button
              variant="primary"
              disabled={target === settings.targetWeightKg}
              onClick={async () => {
                await update({ targetWeightKg: target && target > 25 ? target : null });
                haptic.success();
              }}
            >
              Enregistrer
            </Button>
          </div>
          {data?.proj ? (
            <div className="num mt-3 space-y-1 text-sm">
              <div>
                Tendance : <span className="font-semibold">{fmt1(data.proj.current)} kg</span> ·{' '}
                <span className={data.proj.perWeek <= 0 ? 'text-ok' : 'text-off'}>
                  {data.proj.perWeek > 0 ? '+' : ''}
                  {fmt1(data.proj.perWeek)} kg/semaine
                </span>
              </div>
              {goalLine && <p className="leading-relaxed text-kcal">{goalLine}</p>}
            </div>
          ) : (
            <p className="mt-3 text-xs text-muted">Ajoute au moins 4 pesées sur 7 jours (onglet Suivi) pour activer la projection « plus que X jours ».</p>
          )}
        </Card>

        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pistes', label: "Pistes d'amélioration" },
            { value: 'conseils', label: 'Conseils' },
          ]}
        />

        {tab === 'pistes' &&
          (!data ? (
            <div className="grid h-32 place-items-center">
              <Spinner />
            </div>
          ) : (
            <div className="space-y-2">
              <p className="px-1 text-xs text-muted">Analyse de tes 7 à 30 derniers jours, de la priorité n°1 aux points forts.</p>
              {data.insights.map((i) => {
                const L = LEVEL_STYLE[i.level];
                const A = AREA_ICON[i.area];
                return (
                  <div key={i.id} className="sheen flex gap-3 rounded-2xl border border-line bg-surface p-4" style={tintStyle(AREA_COLOR[i.area], 10)}>
                    <IconBadge color={AREA_COLOR[i.area]}>
                      <A className="h-[18px] w-[18px]" />
                    </IconBadge>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-wide uppercase">
                        <span className="flex items-center gap-1 rounded-full px-2 py-0.5" style={{ color: L.color, background: `color-mix(in srgb, ${L.color} 14%, transparent)` }}>
                          <L.icon className="h-3 w-3" /> {L.label}
                        </span>
                        <span style={{ color: AREA_COLOR[i.area] }}>{AREA_LABEL[i.area]}</span>
                      </div>
                      <div className="font-semibold">{i.title}</div>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{i.text}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

        {tab === 'conseils' && (
          <div>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-3">
              {(Object.keys(GUIDES) as Area[]).map((a) => (
                <Chip key={a} active={area === a} onClick={() => setArea(a)}>
                  {AREA_LABEL[a]}
                </Chip>
              ))}
            </div>
            <SectionTitle>{AREA_LABEL[area]}</SectionTitle>
            <div className="space-y-2">
              {GUIDES[area].map((g, k) => {
                return (
                  <div key={g.t} className={cx('sheen flex gap-3 rounded-2xl border border-line bg-surface p-4')} style={tintStyle(AREA_COLOR[area], 8)}>
                    <IconBadge color={AREA_COLOR[area]} size={32}>
                      <span className="text-sm font-bold">{k + 1}</span>
                    </IconBadge>
                    <div>
                      <div className="font-semibold">{g.t}</div>
                      <p className="mt-0.5 text-sm leading-relaxed text-muted">{g.d}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Screen>
  );
}
