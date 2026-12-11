import { useEffect, useState } from 'react';
import { BarChart3, Camera, Sparkles, ChevronRight, Columns2, Image as ImageIcon, Moon, Plus, Scale, Trash2 } from 'lucide-react';
import type { PhotoPose, ProgressPhoto } from '../../types';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { addPhoto, deletePhotoRow, deleteWeight, getLatestWeights, getPhotos, getRecentSleep, saveWeight } from '../../db/body';
import { analyzeSleep } from '../../lib/sleep';
import { weightGoalLine, weightProjection } from '../../lib/coach';
import { addDays, formatDayShort, formatDuration, formatWeekdayShort, rangeKeys, relativeDayLabel } from '../../lib/dates';
import { fmt1 } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { pickPhoto, type PhotoSource } from '../../lib/camera';
import { compressImage } from '../../lib/image';
import { deletePrivatePhoto, photoSrc, savePrivatePhoto } from '../../lib/files';
import { errorMessage, isUserCancel } from '../../lib/platform';
import { ACCENT, Button, Card, Chip, Empty, NumberField, SectionTitle, tintStyle } from '../../components/ui';
import { LineChart } from '../../components/Charts';
import { Sheet } from '../../components/Sheet';
import { confirmAction } from '../../components/Confirm';
import { celebrate } from '../../components/Celebrate';

export const POSE_LABEL: Record<PhotoPose, string> = { front: 'Face', side: 'Profil', back: 'Dos' };

export function PhotoThumb({ photo, className, onClick }: { photo: ProgressPhoto; className?: string; onClick?: () => void }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    photoSrc(photo.ref).then((s) => alive && setSrc(s)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [photo.ref]);
  return (
    <button onClick={onClick} className={`press overflow-hidden bg-surface-2 ${className ?? ''}`}>
      {src && <img src={src} alt="" className="h-full w-full object-cover" loading="lazy" />}
    </button>
  );
}

export function TrackHome() {
  const settings = useApp((s) => s.settings);
  const today = useApp((s) => s.today);
  const push = useApp((s) => s.push);
  const bump = useApp((s) => s.bump);
  const toast = useApp((s) => s.toast);
  const [weightInput, setWeightInput] = useState<number | null>(null);
  const [poseSheet, setPoseSheet] = useState(false);
  const [pose, setPose] = useState<PhotoPose>('front');
  const [viewer, setViewer] = useState<ProgressPhoto | null>(null);

  const { data } = useQuery(async () => {
    const [sleeps, weights, photos] = await Promise.all([getRecentSleep(14), getLatestWeights(60), getPhotos()]);
    return { sleeps, weights, photos };
  }, []);

  const sleeps = data?.sleeps ?? [];
  const weights = [...(data?.weights ?? [])].reverse();
  const todayWeight = weights.find((w) => w.date === today);

  // Moyenne mobile 7 jours du poids
  const wKeys = rangeKeys(addDays(today, -29), today);
  const wMap = new Map(weights.map((w) => [w.date, w.kg]));
  const avg7 = wKeys.map((k) => {
    const vals = rangeKeys(addDays(k, -6), k)
      .map((d) => wMap.get(d))
      .filter((v): v is number => v != null);
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  });
  const lastAvg = [...avg7].reverse().find((v) => v != null) ?? null;
  const weekAgoAvg = avg7[avg7.length - 8] ?? null;
  const delta = lastAvg != null && weekAgoAvg != null ? lastAvg - weekAgoAvg : null;

  const takePhoto = async (source: PhotoSource) => {
    setPoseSheet(false);
    try {
      const path = await pickPhoto(source);
      if (!path) return;
      const c = await compressImage(path, 1600, 600_000);
      const ref = await savePrivatePhoto(c.base64);
      await addPhoto(today, pose, ref);
      haptic.success();
      bump();
      toast(`Photo ${POSE_LABEL[pose].toLowerCase()} enregistrée (privée)`, { tone: 'success' });
    } catch (e) {
      if (!isUserCancel(e)) toast(errorMessage(e), { tone: 'error' });
    }
  };

  const last7Nights = rangeKeys(addDays(today, -6), today).map((k) => sleeps.find((s) => s.date === k) ?? null);

  return (
    <div className="stagger pb-nav px-4">
      <header className="pt-safe pt-4 pb-2">
        <h1 className="pt-3 text-[26px] font-bold tracking-tight">Suivi</h1>
      </header>

      <button
        onClick={() => push({ name: 'coach' })}
        className="press hero-glow mt-2 flex w-full items-center gap-3 rounded-3xl border border-line-strong bg-surface p-4 text-left"
      >
        <Sparkles className="h-6 w-6 text-protein" />
        <div className="flex-1">
          <div className="font-semibold">Coach</div>
          <div className="text-xs text-muted">Pistes d'amélioration, conseils et objectif de poids</div>
        </div>
        <ChevronRight className="h-5 w-5 text-faint" />
      </button>

      <button
        onClick={() => push({ name: 'stats' })}
        className="press sheen mt-2 flex w-full items-center gap-3 rounded-3xl border border-line bg-surface p-4 text-left"
        style={tintStyle(ACCENT.sky)}
      >
        <BarChart3 className="h-6 w-6 text-sky" />
        <div className="flex-1">
          <div className="font-semibold">Statistiques croisées</div>
          <div className="text-xs text-muted">Calories, protéines, sommeil et force sur 14 / 30 jours</div>
        </div>
        <ChevronRight className="h-5 w-5 text-faint" />
      </button>

      {/* ── Sommeil ── */}
      <SectionTitle
        right={
          <button className="press flex items-center gap-1 text-xs font-semibold text-kcal" onClick={() => push({ name: 'sleepForm', date: today })}>
            <Plus className="h-4 w-4" /> Ma nuit
          </button>
        }
      >
        Sommeil
      </SectionTitle>
      <Card tint={ACCENT.indigo}>
        <div className="flex items-end justify-between gap-1">
          {last7Nights.map((l, i) => {
            const k = addDays(today, i - 6);
            const a = l ? analyzeSleep(l, { prevDayProtein: null, proteinGoal: 1, prevDayKcal: null, kcalGoal: 1, targetH: settings.sleepTargetH }) : null;
            const h = a ? Math.max(6, Math.min(1, a.asleepMin / 600) * 80) : 6;
            const color = !a ? 'var(--color-surface-3)' : a.score >= 75 ? 'var(--color-ok)' : a.score >= 55 ? 'var(--color-carbs)' : 'var(--color-off)';
            return (
              <button key={k} className="press flex flex-1 flex-col items-center gap-1" onClick={() => push({ name: 'sleepForm', date: k })}>
                <span className="num text-[10px] text-muted">{a ? formatDuration(a.asleepMin).replace(' ', '') : ''}</span>
                <div className="w-full max-w-7 rounded-lg" style={{ height: h, background: color }} />
                <span className="text-[10px] text-faint">{formatWeekdayShort(k)}</span>
              </button>
            );
          })}
        </div>
        {sleeps.length === 0 && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted">
            <Moon className="h-4 w-4" /> Saisis ta nuit chaque matin : la récupération musculaire en tient compte.
          </p>
        )}
      </Card>

      {/* ── Poids ── */}
      <SectionTitle>Poids</SectionTitle>
      <Card tint={ACCENT.teal}>
        <div className="flex items-end gap-3">
          <NumberField
            className="flex-1"
            label={todayWeight ? `Pesée du jour (${fmt1(todayWeight.kg)} kg)` : 'Pesée du jour (à jeun)'}
            value={weightInput}
            onChange={setWeightInput}
            suffix="kg"
            placeholder={todayWeight ? fmt1(todayWeight.kg) : '75,0'}
          />
          <Button
            variant="primary"
            disabled={weightInput == null || weightInput < 25 || weightInput > 300}
            onClick={async () => {
              await saveWeight(today, weightInput!);
              const t = settings.targetWeightKg;
              const prevAvg = lastAvg;
              if (t != null && weightInput! <= t && (prevAvg == null || prevAvg > t)) celebrate(`Objectif ${fmt1(t)} kg atteint !`, '🏁');
              setWeightInput(null);
              haptic.success();
              bump();
            }}
          >
            <Scale className="h-4 w-4" /> Enregistrer
          </Button>
        </div>
        {lastAvg != null && (
          <div className="num mt-3 flex gap-4 text-sm">
            <span>
              Moyenne 7 j : <span className="font-semibold">{fmt1(lastAvg)} kg</span>
            </span>
            {delta != null && (
              <span className={delta <= 0 ? 'text-ok' : 'text-off'}>
                {delta > 0 ? '+' : ''}
                {fmt1(delta)} kg / sem.
              </span>
            )}
          </div>
        )}
        {settings.targetWeightKg != null && (
          <p className="mt-2 text-sm leading-relaxed text-kcal">
            {weightGoalLine(weightProjection(weights, today, settings.targetWeightKg), settings.targetWeightKg) ??
              `Objectif : ${fmt1(settings.targetWeightKg)} kg. Encore quelques pesées pour estimer la date d'arrivée.`}
          </p>
        )}
        {settings.targetWeightKg == null && (
          <button className="press mt-2 text-xs font-semibold text-protein" onClick={() => push({ name: 'coach' })}>
            Définir un objectif de poids →
          </button>
        )}
        {weights.length >= 2 && (
          <div className="mt-3">
            <LineChart
              labels={wKeys.map(formatDayShort)}
              series={[
                { name: 'Pesée', color: 'var(--color-faint)', values: wKeys.map((k) => wMap.get(k) ?? null), unit: ' kg', decimals: 1 },
                { name: 'Moyenne 7 j', color: 'var(--color-kcal)', values: avg7.map((v) => (v == null ? null : Math.round(v * 10) / 10)), unit: ' kg', decimals: 1 },
              ]}
              height={140}
            />
          </div>
        )}
        {todayWeight && (
          <button
            className="press mt-2 text-xs text-faint"
            onClick={async () => {
              await deleteWeight(today);
              bump();
            }}
          >
            Supprimer la pesée du jour
          </button>
        )}
      </Card>

      {/* ── Photos ── */}
      <SectionTitle
        right={
          (data?.photos.length ?? 0) >= 2 ? (
            <button className="press flex items-center gap-1 text-xs font-semibold text-kcal" onClick={() => push({ name: 'photoCompare' })}>
              <Columns2 className="h-4 w-4" /> Comparer
            </button>
          ) : undefined
        }
      >
        Photos privées
      </SectionTitle>
      <Card tint={ACCENT.pink}>
        <Button full variant="secondary" icon={<Camera className="h-5 w-5" />} onClick={() => setPoseSheet(true)}>
          Nouvelle photo de progression
        </Button>
        {(data?.photos.length ?? 0) === 0 ? (
          <Empty title="Aucune photo" text="Stockées uniquement dans la mémoire privée de l'app, jamais dans ta galerie." />
        ) : (
          <div className="mt-3 grid grid-cols-3 gap-1.5">
            {data!.photos.slice(0, 30).map((p) => (
              <div key={p.id} className="relative">
                <PhotoThumb photo={p} className="aspect-[3/4] w-full rounded-xl" onClick={() => setViewer(p)} />
                <span className="pointer-events-none absolute bottom-1 left-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px]">
                  {formatDayShort(p.date)} · {POSE_LABEL[p.pose]}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Sheet open={poseSheet} onClose={() => setPoseSheet(false)} title="Nouvelle photo">
        <div className="space-y-4 pb-2">
          <div className="flex gap-2">
            {(Object.keys(POSE_LABEL) as PhotoPose[]).map((p) => (
              <Chip key={p} active={pose === p} onClick={() => setPose(p)}>
                {POSE_LABEL[p]}
              </Chip>
            ))}
          </div>
          <p className="text-xs text-muted">Conseil : même lieu, même lumière, même heure (le matin à jeun) pour des comparaisons fiables.</p>
          <Button variant="accent" size="lg" full icon={<Camera className="h-5 w-5" />} onClick={() => takePhoto('camera')}>
            Prendre la photo
          </Button>
          <Button full icon={<ImageIcon className="h-5 w-5" />} onClick={() => takePhoto('gallery')}>
            Importer depuis la galerie
          </Button>
        </div>
      </Sheet>

      <Sheet open={!!viewer} onClose={() => setViewer(null)} title={viewer ? `${relativeDayLabel(viewer.date)} · ${POSE_LABEL[viewer.pose]}` : ''} tall>
        {viewer && (
          <div className="flex h-full flex-col gap-3 pb-2">
            <PhotoThumb photo={viewer} className="min-h-0 w-full flex-1 rounded-2xl" />
            <Button
              variant="danger"
              full
              icon={<Trash2 className="h-4 w-4" />}
              onClick={async () => {
                const ok = await confirmAction({ title: 'Supprimer cette photo ?', message: 'Elle sera définitivement effacée du téléphone.', confirmLabel: 'Supprimer la photo', danger: true });
                if (!ok) return;
                await deletePrivatePhoto(viewer.ref);
                await deletePhotoRow(viewer.id);
                setViewer(null);
                bump();
              }}
            >
              Supprimer la photo
            </Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
