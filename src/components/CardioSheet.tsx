import { useEffect, useMemo, useState } from 'react';
import { Bike, CalendarDays, Footprints, HeartPulse, Mountain, Trash2, Waves, Zap, Activity, type LucideIcon } from 'lucide-react';
import type { CardioSession, CardioType } from '../types';
import { useApp } from '../store/app';
import { CARDIO_TYPES, cardioBonus, estimateCardioKcal } from '../lib/cardio';
import { deleteCardio, saveCardio } from '../db/cardio';
import { relativeDayLabel, todayKey } from '../lib/dates';
import { fmtInt } from '../lib/format';
import { haptic } from '../lib/haptics';
import { Sheet } from './Sheet';
import { Button, Chip, Label, NumberField, TextField, IconButton } from './ui';
import { DatePickerSheet } from './DatePickerSheet';
import { celebrate } from './Celebrate';
import { confirmAction } from './Confirm';

export const CARDIO_ICON: Record<CardioType, LucideIcon> = {
  treadmill: Mountain,
  walk: Footprints,
  run: Zap,
  bike: Bike,
  elliptical: Activity,
  stairs: Mountain,
  rower: Waves,
  hiit: HeartPulse,
  other: Activity,
};

/** Ajout / modification d'une séance de cardio, avec estimation des calories en direct. */
export function CardioSheet({
  open,
  initial,
  date: initialDate,
  weightKg,
  onClose,
}: {
  open: boolean;
  initial: CardioSession | null;
  date?: string;
  weightKg: number | null;
  onClose: () => void;
}) {
  const settings = useApp((s) => s.settings);
  const bump = useApp((s) => s.bump);
  const [date, setDate] = useState(initialDate ?? todayKey());
  const [type, setType] = useState<CardioType>('treadmill');
  const [duration, setDuration] = useState<number | null>(30);
  const [speed, setSpeed] = useState<number | null>(5);
  const [incline, setIncline] = useState<number | null>(12);
  const [deviceKcal, setDeviceKcal] = useState<number | null>(null);
  const [hr, setHr] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [pickDate, setPickDate] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setDate(initial.date);
      setType(initial.type);
      setDuration(initial.durationMin);
      setSpeed(initial.speedKmh);
      setIncline(initial.inclinePct);
      setDeviceKcal(initial.kcalSource === 'device' ? initial.kcal : null);
      setHr(initial.avgHr);
      setNote(initial.note ?? '');
    } else {
      setDate(initialDate ?? todayKey());
      setType('treadmill');
      setDuration(30);
      setSpeed(5);
      setIncline(12);
      setDeviceKcal(null);
      setHr(null);
      setNote('');
    }
  }, [open, initial, initialDate]);

  const t = CARDIO_TYPES[type];
  const weight = weightKg ?? settings.weightKg ?? 70;
  const estimate = useMemo(
    () => estimateCardioKcal({ type, durationMin: duration ?? 0, speedKmh: t.usesSpeed ? speed : null, inclinePct: t.usesSpeed ? incline : null, weightKg: weight }),
    [type, duration, speed, incline, weight, t.usesSpeed],
  );
  const kcal = deviceKcal ?? estimate;
  const bonus = cardioBonus(kcal, settings);

  const save = async () => {
    await saveCardio({
      id: initial?.id,
      date,
      type,
      durationMin: duration ?? 0,
      speedKmh: t.usesSpeed ? speed : null,
      inclinePct: t.usesSpeed ? incline : null,
      kcal,
      kcalSource: deviceKcal != null ? 'device' : 'estimate',
      avgHr: hr,
      note: note.trim() || null,
    });
    if (!initial) celebrate(`Cardio enregistré · ${fmtInt(kcal)} kcal`, '🔥', 'small');
    else haptic.success();
    bump();
    onClose();
  };

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={initial ? 'Modifier la séance cardio' : 'Nouvelle séance cardio'}
        tall
        footer={
          <div className="flex gap-2">
            {initial && (
              <IconButton
                label="Supprimer la séance"
                className="h-12 w-12 shrink-0 rounded-2xl bg-danger/15 text-danger"
                onClick={async () => {
                  const ok = await confirmAction({ title: 'Supprimer cette séance ?', confirmLabel: 'Supprimer la séance', danger: true });
                  if (!ok) return;
                  await deleteCardio(initial.id);
                  bump();
                  onClose();
                }}
              >
                <Trash2 className="h-5 w-5" />
              </IconButton>
            )}
            <Button variant="accent" size="lg" full disabled={!duration || kcal <= 0} onClick={save}>
              Enregistrer · {fmtInt(kcal)} kcal
            </Button>
          </div>
        }
      >
        <div className="space-y-5 pb-2">
          <button onClick={() => setPickDate(true)} className="press flex items-center gap-2 rounded-full border border-line bg-surface-2 px-3.5 py-2 text-sm">
            <CalendarDays className="h-4 w-4" /> {relativeDayLabel(date)}
          </button>

          <div>
            <Label>Activité</Label>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(CARDIO_TYPES) as CardioType[]).map((k) => {
                const Icon = CARDIO_ICON[k];
                return (
                  <Chip
                    key={k}
                    active={type === k}
                    onClick={() => {
                      setType(k);
                      const d = CARDIO_TYPES[k];
                      if (d.usesSpeed) {
                        setSpeed(d.defaultSpeed ?? 5);
                        setIncline(d.defaultIncline ?? 0);
                      }
                    }}
                  >
                    <span className="flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5" />
                      {CARDIO_TYPES[k].label}
                    </span>
                  </Chip>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <NumberField label="Durée" value={duration} onChange={setDuration} suffix="min" integer min={1} max={600} />
            {t.usesSpeed && <NumberField label="Vitesse" value={speed} onChange={setSpeed} suffix="km/h" />}
            {t.usesSpeed && <NumberField label="Inclinaison" value={incline} onChange={setIncline} suffix="%" min={0} max={40} />}
          </div>

          <div className="rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted">Estimation Forge</span>
              <span className="num text-lg font-bold text-coral">{fmtInt(estimate)} kcal</span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-faint">
              {t.usesSpeed
                ? `Équation ACSM (vitesse + pente) pour ${fmtInt(weight)} kg, calories nettes (hors métabolisme de repos).`
                : `Estimation par METs pour ${fmtInt(weight)} kg, calories nettes.`}
            </p>
          </div>

          <NumberField
            label="Calories affichées par le tapis ou la montre (optionnel, prioritaire)"
            value={deviceKcal}
            onChange={setDeviceKcal}
            suffix="kcal"
            integer
            placeholder="ex. 310"
          />
          <NumberField label="Fréquence cardiaque moyenne (optionnel)" value={hr} onChange={setHr} suffix="bpm" integer min={40} max={230} />
          <TextField label="Note (optionnel)" value={note} onChange={setNote} placeholder="Ex. pente 12 %, bonnes sensations" />

          {bonus > 0 && (
            <p className="rounded-2xl bg-kcal/10 px-4 py-3 text-sm text-kcal">
              +{fmtInt(bonus)} kcal ajoutées à ton budget de ce jour ({settings.cardioEatBackPct} % de la dépense).
            </p>
          )}
        </div>
      </Sheet>
      <DatePickerSheet
        open={pickDate}
        title="Date de la séance"
        initial={date}
        confirmLabel={(l) => `Choisir : ${l}`}
        onClose={() => setPickDate(false)}
        onPick={(d) => {
          setPickDate(false);
          setDate(d);
        }}
      />
    </>
  );
}
