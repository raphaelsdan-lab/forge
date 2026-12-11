import { useState } from 'react';
import { ArrowRightLeft, CircleCheck, Lightbulb, Sparkles, TriangleAlert } from 'lucide-react';
import { useApp } from '../store/app';
import { useQuery } from '../hooks/useQuery';
import { getEntries } from '../db/food';
import { getCardioKcalByDate } from '../db/cardio';
import { cardioBonus } from '../lib/cardio';
import { analyzeDayEntries, isConcern, MACRO_META, type Advice, type MacroKey, type MacroReport } from '../lib/dayAnalysis';
import { analyzeDayAI, type DayAdvice } from '../lib/gemini';
import { MEAL_LABEL, macrosOf } from '../lib/nutrition';
import { relativeDayLabel } from '../lib/dates';
import { fmtG, fmtInt } from '../lib/format';
import { errorMessage } from '../lib/platform';
import { haptic } from '../lib/haptics';
import { ACCENT, Button, Card, Empty, IconBadge, ProgressBar, Screen, SectionTitle, Spinner, cx, tintStyle } from '../components/ui';

export function DayAnalysis({ date }: { date: string }) {
  const settings = useApp((s) => s.settings);
  const [focus, setFocus] = useState<MacroKey>('kcal');
  const [ai, setAi] = useState<DayAdvice | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const { data } = useQuery(async () => {
    const [entries, cardio] = await Promise.all([getEntries(date), getCardioKcalByDate(date, date)]);
    return { entries, bonus: cardioBonus(cardio.get(date) ?? 0, settings) };
  }, [date, settings.cardioEatBackPct, settings.trainingFocus]);
  const entries = data?.entries;
  if (!entries) {
    return (
      <Screen title="Analyse de la journée">
        <div className="grid h-40 place-items-center">
          <Spinner />
        </div>
      </Screen>
    );
  }
  const r = analyzeDayEntries(entries, settings, settings.kcalGoal + (data?.bonus ?? 0));
  const m = r.macros.find((x) => x.key === focus)!;
  const meta = MACRO_META[focus];
  const unit = meta.unit;

  const runAi = async () => {
    setAiBusy(true);
    setAiError(null);
    try {
      const lines = entries.map((e) => {
        const mm = macrosOf(e);
        return { meal: MEAL_LABEL[e.meal], name: e.name, qty: e.qty, unit: e.unit, kcal: mm.kcal, p: mm.protein, c: mm.carbs, f: mm.fat };
      });
      const res = await analyzeDayAI(settings, lines, { kcal: r.totals.kcal, p: r.totals.protein, c: r.totals.carbs, f: r.totals.fat });
      haptic.success();
      setAi(res);
    } catch (e) {
      setAiError(errorMessage(e));
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <Screen title="Analyse de la journée" subtitle={relativeDayLabel(date)}>
      {entries.length === 0 ? (
        <Empty title="Aucun aliment ce jour-là" text="Ajoute tes repas pour obtenir l'analyse." />
      ) : (
        <div className="stagger space-y-4 pt-4">
          {/* Synthèse de la macro sélectionnée */}
          <Card className="hero-glow border-line-strong">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide" style={{ color: meta.color }}>
              {meta.label}
            </div>
            <p className="text-[15px] leading-relaxed">{m.headline}</p>
          </Card>

          {/* Les 4 macros */}
          <div className="grid grid-cols-2 gap-2">
            {r.macros.map((x) => {
              const mm = MACRO_META[x.key];
              const bad = isConcern(x);
              return (
                <button
                  key={x.key}
                  onClick={() => {
                    haptic.select();
                    setFocus(x.key);
                  }}
                  className={cx('press sheen rounded-2xl border bg-surface p-3 text-left', focus === x.key ? 'border-line-strong' : 'border-line')}
                  style={focus === x.key ? tintStyle(mm.color, 16) : undefined}
                >
                  <div className="flex items-center justify-between text-xs text-muted">
                    <span>{mm.label}</span>
                    {bad ? <TriangleAlert className="h-3.5 w-3.5 text-off" /> : <CircleCheck className="h-3.5 w-3.5 text-ok" />}
                  </div>
                  <div className="num mt-0.5 text-lg font-bold" style={{ color: bad ? 'var(--color-off)' : mm.color }}>
                    {fmtInt(x.consumed)}
                    <span className="text-xs font-medium text-muted"> {mm.unit}</span>
                  </div>
                  <div className="mt-1.5">
                    <ZoneBar r={x} color={mm.color} compact />
                  </div>
                  <div className="mt-1 truncate text-[10px] text-faint">{x.direction}</div>
                </button>
              );
            })}
          </div>

          {/* Zone cible et règle de lecture */}
          <Card>
            <ZoneBar r={m} color={meta.color} />
            <p className="mt-3 text-sm leading-relaxed text-muted">{m.rule}</p>
          </Card>

          {/* D'où vient la macro sélectionnée */}
          <div>
            <SectionTitle>D'où viennent tes {meta.label.toLowerCase()}</SectionTitle>
            <Card className="space-y-3">
              {m.top.length === 0 && <p className="text-sm text-muted">Aucun apport notable.</p>}
              {m.top.slice(0, 8).map((c) => (
                <div key={c.entry.id}>
                  <div className="mb-1 flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm">
                      {c.entry.name}
                      <span className="text-faint"> · {MEAL_LABEL[c.entry.meal]}</span>
                    </span>
                    <span className="num shrink-0 text-sm font-semibold" style={{ color: meta.color }}>
                      {focus === 'kcal' ? fmtInt(c.amount) : fmtG(c.amount)} {unit}
                    </span>
                    <span className="num w-10 shrink-0 text-right text-xs text-muted">{fmtInt(c.share * 100)} %</span>
                  </div>
                  <ProgressBar value={c.share} max={1} color={meta.color} height={5} />
                </div>
              ))}
            </Card>
          </div>

          {/* Conseils pour la prochaine fois, propres à la macro sélectionnée */}
          <div>
            <SectionTitle>Pour la prochaine fois · {meta.label.toLowerCase()}</SectionTitle>
            <div className="space-y-2">
              {m.advice.map((a) => (
                <AdviceCard key={a.title} a={a} />
              ))}
            </div>
          </div>

          {/* Répartition par repas */}
          <div>
            <SectionTitle>Répartition par repas</SectionTitle>
            <Card className="space-y-3">
              {r.meals.map((x) => (
                <div key={x.meal}>
                  <div className="num mb-1 flex justify-between text-sm">
                    <span>{x.label}</span>
                    <span className="text-muted">
                      {fmtInt(x.totals.kcal)} kcal · P {fmtInt(x.totals.protein)} · G {fmtInt(x.totals.carbs)} · L {fmtInt(x.totals.fat)}
                    </span>
                  </div>
                  <ProgressBar value={x.share} max={1} color="var(--color-kcal)" height={5} />
                </div>
              ))}
            </Card>
          </div>

          {/* Conseils IA */}
          <div>
            <SectionTitle>Conseils personnalisés (IA)</SectionTitle>
            {!ai && (
              <Card tint={ACCENT.violet} className="space-y-3">
                <p className="text-sm leading-relaxed text-muted">
                  L'IA relit toute ta journée et te propose des remplacements adaptés à TES aliments et à tes objectifs (1 requête du modèle rapide).
                </p>
                {aiError && <p className="text-sm text-danger">{aiError}</p>}
                <Button variant="primary" full loading={aiBusy} icon={<Sparkles className="h-4 w-4" />} onClick={runAi}>
                  Analyser ma journée avec l'IA
                </Button>
              </Card>
            )}
            {ai && (
              <div className="space-y-2">
                <Card tint={ACCENT.violet}>
                  <p className="text-[15px] leading-relaxed">{ai.summary}</p>
                </Card>
                {ai.culprits.map((c, i) => (
                  <div key={i} className="sheen rounded-2xl border border-line bg-surface p-4" style={tintStyle(ACCENT.violet, 8)}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{c.food}</span>
                      <span className="shrink-0 text-[11px] font-semibold uppercase" style={{ color: 'var(--color-off)' }}>
                        {c.macro}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted">{c.why}</p>
                    <p className="mt-2 flex gap-2 text-sm leading-relaxed">
                      <ArrowRightLeft className="mt-0.5 h-4 w-4 shrink-0 text-kcal" />
                      <span>{c.swap}</span>
                    </p>
                  </div>
                ))}
                {ai.tips.length > 0 && (
                  <Card>
                    <div className="mb-2 flex items-center gap-2 font-semibold">
                      <Lightbulb className="h-4 w-4 text-amber" /> Pour demain
                    </div>
                    <ul className="space-y-1.5">
                      {ai.tips.map((t) => (
                        <li key={t} className="text-sm leading-relaxed text-muted">
                          • {t}
                        </li>
                      ))}
                    </ul>
                  </Card>
                )}
                <p className="px-1 text-[11px] text-faint">Analyse par {ai.model}</p>
              </div>
            )}
          </div>
        </div>
      )}
    </Screen>
  );
}


const TONE: Record<Advice['tone'], { color: string; Icon: typeof Lightbulb }> = {
  good: { color: ACCENT.mint, Icon: CircleCheck },
  tip: { color: ACCENT.amber, Icon: ArrowRightLeft },
  warn: { color: 'var(--color-off)', Icon: TriangleAlert },
};

function AdviceCard({ a }: { a: Advice }) {
  const t = TONE[a.tone];
  return (
    <div className="sheen flex gap-3 rounded-2xl border border-line bg-surface p-4" style={tintStyle(t.color, 9)}>
      <IconBadge color={t.color}>
        <t.Icon className="h-[18px] w-[18px]" />
      </IconBadge>
      <div className="min-w-0">
        <div className="font-semibold">{a.title}</div>
        <p className="mt-1 text-sm leading-relaxed text-muted">{a.text}</p>
      </div>
    </div>
  );
}

/** Jauge avec la zone cible surlignée et un repère sur la valeur du jour. */
function ZoneBar({ r, color, compact }: { r: MacroReport; color: string; compact?: boolean }) {
  const max = Math.max(r.zone[1] * 1.25, r.consumed * 1.05, 1);
  const pct = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const inZone = !isConcern(r);
  return (
    <div>
      <div className={cx('relative w-full overflow-hidden rounded-full bg-surface-3', compact ? 'h-1.5' : 'h-3')}>
        <div
          className="absolute inset-y-0 rounded-full"
          style={{ left: pct(r.zone[0]), width: `calc(${pct(r.zone[1])} - ${pct(r.zone[0])})`, background: `color-mix(in srgb, ${color} 30%, transparent)` }}
        />
        <div
          className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700"
          style={{ width: pct(r.consumed), background: inZone ? color : 'var(--color-off)', opacity: 0.9 }}
        />
      </div>
      {!compact && (
        <div className="num mt-1.5 flex justify-between text-[11px] text-muted">
          <span>
            Aujourd'hui <span className="font-semibold text-ink">{fmtInt(r.consumed)}</span>
          </span>
          <span>
            Zone {fmtInt(r.zone[0])}–{fmtInt(r.zone[1])} {MACRO_META[r.key].unit}
          </span>
        </div>
      )}
    </div>
  );
}
