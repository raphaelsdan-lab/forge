import { useState } from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import type { CardioSession } from '../../types';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getRecentCardio, getCardioRange } from '../../db/cardio';
import { getLatestWeights } from '../../db/body';
import { CARDIO_TYPES, cardioBonus } from '../../lib/cardio';
import { addDays, formatDuration, formatWeekdayShort, rangeKeys, relativeDayLabel, weekStart } from '../../lib/dates';
import { fmt1, fmtInt } from '../../lib/format';
import { ACCENT, Button, Card, Empty, IconBadge, ProgressBar, SectionTitle } from '../../components/ui';
import { CARDIO_ICON, CardioSheet } from '../../components/CardioSheet';

export function CardioHome() {
  const settings = useApp((s) => s.settings);
  const today = useApp((s) => s.today);
  const [edit, setEdit] = useState<CardioSession | null>(null);
  const [adding, setAdding] = useState(false);
  const monday = weekStart(today);

  const { data } = useQuery(async () => {
    const [recent, week, weights] = await Promise.all([getRecentCardio(40), getCardioRange(monday, addDays(monday, 6)), getLatestWeights(1)]);
    return { recent, week, weight: weights[0]?.kg ?? null };
  }, [monday]);

  const week = data?.week ?? [];
  const sessions = week.length;
  const target = Math.max(1, settings.cardioPerWeek);
  const minutes = week.reduce((a, s) => a + s.durationMin, 0);
  const kcal = week.reduce((a, s) => a + s.kcal, 0);
  const days = rangeKeys(monday, addDays(monday, 6));
  const maxDay = Math.max(1, ...days.map((d) => week.filter((s) => s.date === d).reduce((a, s) => a + s.kcal, 0)));

  return (
    <div className="space-y-3">
      <Card tint={ACCENT.coral}>
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-medium text-muted">Cette semaine</div>
            <div className="num text-2xl font-bold">
              {sessions}
              <span className="text-base font-medium text-muted"> / {settings.cardioPerWeek || '–'} séances</span>
            </div>
          </div>
          <div className="num text-right text-sm text-muted">
            <div>
              <span className="font-semibold text-ink">{formatDuration(minutes)}</span>
            </div>
            <div>
              <span className="font-semibold text-coral">{fmtInt(kcal)}</span> kcal
            </div>
          </div>
        </div>
        <div className="my-3">
          <ProgressBar value={sessions} max={target} color="var(--color-coral)" />
        </div>
        <div className="flex items-end justify-between gap-1.5">
          {days.map((d) => {
            const k = week.filter((s) => s.date === d).reduce((a, s) => a + s.kcal, 0);
            return (
              <div key={d} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full max-w-7 rounded-md"
                  style={{ height: k ? 8 + (k / maxDay) * 44 : 6, background: k ? 'var(--color-coral)' : 'var(--color-surface-3)' }}
                />
                <span className={`text-[10px] ${d === today ? 'font-bold text-ink' : 'text-faint'}`}>{formatWeekdayShort(d)}</span>
              </div>
            );
          })}
        </div>
        {sessions >= settings.cardioPerWeek && settings.cardioPerWeek > 0 && (
          <p className="mt-3 text-sm text-ok">Objectif de la semaine atteint 🔥</p>
        )}
      </Card>

      <Button variant="accent" size="lg" full icon={<Plus className="h-5 w-5" />} onClick={() => setAdding(true)}>
        Ajouter une séance cardio
      </Button>

      <SectionTitle>Historique cardio</SectionTitle>
      {(data?.recent.length ?? 0) === 0 ? (
        <Empty title="Aucune séance" text="Tapis incliné, vélo, course… Saisis vitesse et pente, ou les calories de ta montre." />
      ) : (
        <ul className="overflow-hidden rounded-3xl border border-line bg-surface">
          {data!.recent.map((s, i) => {
            const Icon = CARDIO_ICON[s.type];
            const bonus = cardioBonus(s.kcal, settings);
            return (
              <li key={s.id} className={i ? 'border-t border-line' : ''}>
                <button className="press flex w-full items-center gap-3 px-4 py-3 text-left active:bg-surface-2" onClick={() => setEdit(s)}>
                  <IconBadge color={ACCENT.coral}>
                    <Icon className="h-[18px] w-[18px]" />
                  </IconBadge>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">
                      {CARDIO_TYPES[s.type].label} · {formatDuration(s.durationMin)}
                    </div>
                    <div className="num text-xs text-muted">
                      {relativeDayLabel(s.date)}
                      {s.speedKmh ? ` · ${fmt1(s.speedKmh)} km/h` : ''}
                      {s.inclinePct ? ` · ${fmt1(s.inclinePct)} %` : ''}
                      {bonus ? ` · +${fmtInt(bonus)} kcal au budget` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num font-semibold text-coral">{fmtInt(s.kcal)}</div>
                    <div className="text-[10px] text-faint">{s.kcalSource === 'device' ? 'montre' : 'estimé'}</div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-faint" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <CardioSheet open={adding || !!edit} initial={edit} weightKg={data?.weight ?? null} onClose={() => {
        setAdding(false);
        setEdit(null);
      }} />
    </div>
  );
}
