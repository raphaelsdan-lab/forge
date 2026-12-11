import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, ChevronRight, Download, ExternalLink, Eye, EyeOff, FolderOpen, KeyRound, Ruler, Share2, ShieldCheck, Upload } from 'lucide-react';
import type { ReminderSettings, Settings as S } from '../../types';
import { ensureNotificationPermission, exactAlarmsAllowed, pendingRemindersCount, requestExactAlarms, testNotification } from '../../lib/notifications';
import { planReminders } from '../../services/reminders';
import { ActivityFields, IdentityFields, NeedsPreview, pickProfile, type ProfileDraft } from '../../components/ProfileForm';
import { computeNeeds, profileFromSettings } from '../../lib/needs';
import { useApp } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getAiUsage } from '../../db/catalog';
import { testApiKey } from '../../lib/gemini';
import { backupUri, exportBackup, importBackup, listBackups, shareBackup, BACKUP_DIR } from '../../lib/backup';
import { errorMessage, isNative } from '../../lib/platform';
import { haptic } from '../../lib/haptics';
import { fmtInt } from '../../lib/format';
import { relativeDayLabel, todayKey } from '../../lib/dates';
import { loadSettings } from '../../db/settings';
import { Button, Card, NumberField, Screen, SectionTitle, TextField, Toggle } from '../../components/ui';
import { confirmAction } from '../../components/Confirm';

function ReminderRow({
  label,
  checked,
  onToggle,
  time,
  onTime,
  children,
}: {
  label: string;
  checked: boolean;
  onToggle: (v: boolean) => void;
  time?: string;
  onTime?: (t: string) => void;
  children?: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-3 py-2.5">
        <span className={`min-w-0 flex-1 text-[15px] ${checked ? '' : 'text-muted'}`}>{label}</span>
        {time && onTime && checked && (
          <input
            type="time"
            value={time}
            onChange={(e) => onTime(e.target.value)}
            className="num h-10 w-[92px] shrink-0 rounded-xl border border-line bg-surface-2 px-2 text-center text-sm outline-none"
          />
        )}
        <button
          role="switch"
          aria-checked={checked}
          aria-label={label}
          onClick={() => {
            haptic.select();
            onToggle(!checked);
          }}
          className={`press relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-kcal' : 'bg-surface-3'}`}
        >
          <span className={`absolute top-1 left-0 h-5 w-5 rounded-full bg-white transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
        </button>
      </div>
      {checked && children}
    </div>
  );
}

function Hint({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-muted">{children}</p>;
}

export function openExternal(url: string) {
  if (isNative) window.location.href = url;
  else window.open(url, '_blank', 'noopener');
}

/** Réglages édités localement puis enregistrés automatiquement (sans recharger toute l'app à chaque frappe). */
function useAutoSave() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const [local, setLocal] = useState<S>(settings);
  const pending = useRef<Partial<S>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const p = pending.current;
    pending.current = {};
    if (Object.keys(p).length) void update(p);
  };
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof S>(key: K, value: S[K]) => {
    setLocal((l) => ({ ...l, [key]: value }));
    pending.current = { ...pending.current, [key]: value };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };
  return { s: local, set, setLocal, flush };
}

export function SettingsScreen() {
  const push = useApp((s) => s.push);
  const toast = useApp((s) => s.toast);
  const update = useApp((s) => s.updateSettings);
  const setReady = useApp((s) => s.setReady);
  const bump = useApp((s) => s.bump);
  const { s, set, setLocal, flush } = useAutoSave();
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [withPhotos, setWithPhotos] = useState(false);
  const [lastExport, setLastExport] = useState<string | null>(null);
  const [exact, setExact] = useState<boolean | null>(null);
  useEffect(() => {
    if (isNative) void exactAlarmsAllowed().then(setExact);
  }, []);
  const setProfile = (p: Partial<ProfileDraft>) => {
    for (const [k, v] of Object.entries(p)) set(k as keyof S, v as never);
    if (p.creatineEnabled === false) set('reminders', { ...s.reminders, creatine: false });
  };
  const setR = <K extends keyof ReminderSettings>(key: K, value: ReminderSettings[K]) => set('reminders', { ...s.reminders, [key]: value });
  const fileInput = useRef<HTMLInputElement>(null);

  const { data: usage } = useQuery(() => getAiUsage(todayKey()), []);
  const { data: backups } = useQuery(() => listBackups(), []);
  const used = (m: string) => usage?.find((u) => u.model === m.trim());

  const macroKcal = s.proteinGoal * 4 + s.carbsGoal * 4 + s.fatGoal * 9;

  return (
    <Screen title="Réglages" onBack={() => { flush(); useApp.getState().pop(); }}>
      {/* ── Profil ── */}
      <SectionTitle>Profil {s.profileName ? `· ${s.profileName}` : ''}</SectionTitle>
      <Card className="space-y-5">
        <Hint>Tes infos servent à calculer tes besoins. Modifier le profil ne change pas tes objectifs tant que tu ne touches pas « Appliquer ».</Hint>
        <IdentityFields v={pickProfile(s)} onChange={setProfile} />
        <ActivityFields v={pickProfile(s)} onChange={setProfile} />
        <NeedsPreview v={pickProfile(s)} settings={s} />
        <Button
          variant="primary"
          full
          disabled={!profileFromSettings(s)}
          onClick={async () => {
            const p = profileFromSettings(s);
            if (!p) return;
            const n = computeNeeds(p);
            const ok = await confirmAction({
              title: 'Appliquer les objectifs calculés ?',
              message: `${n.kcal} kcal · ${n.protein} g de protéines · ${n.carbs} g de glucides · ${n.fat} g de lipides · ${(n.waterMl / 1000).toString().replace('.', ',')} L d'eau. Tes objectifs actuels seront remplacés.`,
              confirmLabel: 'Appliquer les objectifs',
            });
            if (!ok) return;
            set('kcalGoal', n.kcal);
            set('proteinGoal', n.protein);
            set('carbsGoal', n.carbs);
            set('fatGoal', n.fat);
            set('waterGoalMl', n.waterMl);
            flush();
            haptic.success();
            toast('Objectifs mis à jour ✓', { tone: 'success' });
          }}
        >
          Appliquer ces objectifs
        </Button>
      </Card>

      {/* ── Objectifs ── */}
      <SectionTitle>Objectifs quotidiens</SectionTitle>
      <Card className="space-y-3">
        <Hint>
          Calories et protéines sont tes deux priorités : ce sont elles qui colorent le calendrier. Glucides et lipides sont des repères ; « Recalculer
          glucides » remplit les calories restantes une fois protéines et lipides fixés.
        </Hint>
        <div className="grid grid-cols-2 gap-3">
          <NumberField label="Calories" value={s.kcalGoal} onChange={(v) => set('kcalGoal', v ?? 2000)} suffix="kcal" integer />
          <NumberField label="Protéines" value={s.proteinGoal} onChange={(v) => set('proteinGoal', v ?? 155)} suffix="g" integer />
          <NumberField label="Glucides" value={s.carbsGoal} onChange={(v) => set('carbsGoal', v ?? 0)} suffix="g" integer />
          <NumberField label="Lipides" value={s.fatGoal} onChange={(v) => set('fatGoal', v ?? 0)} suffix="g" integer />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 px-3 py-2">
          <span className={`num text-xs ${Math.abs(macroKcal - s.kcalGoal) > 50 ? 'text-off' : 'text-muted'}`}>
            Macros = {fmtInt(macroKcal)} kcal ({macroKcal - s.kcalGoal >= 0 ? '+' : ''}
            {fmtInt(macroKcal - s.kcalGoal)})
          </span>
          <Button
            size="sm"
            className="shrink-0 whitespace-nowrap"
            onClick={() => {
              const carbs = Math.max(0, Math.round((s.kcalGoal - s.proteinGoal * 4 - s.fatGoal * 9) / 4));
              set('carbsGoal', carbs);
              haptic.success();
            }}
          >
            Recalculer glucides
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <NumberField label="Eau" value={s.waterGoalMl / 1000} onChange={(v) => set('waterGoalMl', Math.round((v ?? 2.5) * 1000))} suffix="L" />
          {s.creatineEnabled && <NumberField label="Créatine" value={s.creatineGrams} onChange={(v) => set('creatineGrams', v ?? 5)} suffix="g" />}
          <NumberField label="Sommeil" value={s.sleepTargetH} onChange={(v) => set('sleepTargetH', v ?? 8)} suffix="h" />
        </div>
      </Card>

      <SectionTitle>Calendrier & lissage</SectionTitle>
      <Card className="space-y-3">
        <p className="text-xs leading-relaxed text-muted">
          Un jour est <span className="text-ok">vert</span> si les calories restent entre −{s.kcalUnderTolPct} % et +{s.kcalOverTolPct} % de l'objectif et
          les protéines ≥ objectif −{s.proteinTolPct} %. Sinon il est <span className="text-off">orange</span>.
        </p>
        <div className="grid grid-cols-3 gap-3">
          <NumberField compact label="Excès toléré" value={s.kcalOverTolPct} onChange={(v) => set('kcalOverTolPct', v ?? 5)} suffix="%" integer min={0} max={50} />
          <NumberField compact label="Déficit toléré" value={s.kcalUnderTolPct} onChange={(v) => set('kcalUnderTolPct', v ?? 20)} suffix="%" integer min={0} max={60} />
          <NumberField compact label="Protéines" value={s.proteinTolPct} onChange={(v) => set('proteinTolPct', v ?? 5)} suffix="%" integer min={0} max={50} />
        </div>
        <div className="border-t border-line pt-1">
          <Hint>
            Lissage : si tu as mangé 300 kcal de trop cette semaine, le budget des 3 jours suivants baisse de 100 kcal par jour (et
            inversement), sans jamais dépasser « Ajustement max ». Désactivé : la carte « Moyenne 7 jours » te le suggère simplement.
          </Hint>
          <Toggle
            checked={s.smoothingApply}
            onChange={(v) => set('smoothingApply', v)}
            label="Appliquer le budget lissé (7 jours)"
            hint="Compense en douceur les écarts récents sur les jours suivants."
          />
          <div className="grid grid-cols-2 gap-3 pb-1">
            <NumberField compact label="Étaler sur" value={s.smoothingDays} onChange={(v) => set('smoothingDays', v ?? 3)} suffix="jours" integer min={1} max={7} />
            <NumberField compact label="Ajustement max" value={s.smoothingMaxPct} onChange={(v) => set('smoothingMaxPct', v ?? 12)} suffix="%" integer min={0} max={30} />
          </div>
        </div>
      </Card>

      {/* ── IA ── */}
      <SectionTitle>Intelligence artificielle (gratuite)</SectionTitle>
      <Card className="space-y-4">
        <Hint>
          Deux modèles Gemini gratuits : le principal, plus précis, analyse les photos d'assiette ; le secondaire, plus rapide, lit les étiquettes et
          le texte. Si le principal a épuisé son quota du jour, l'app bascule toute seule sur le secondaire.
        </Hint>
        <TextField
          label="Clé API Google AI Studio"
          type={showKey ? 'text' : 'password'}
          value={s.apiKey}
          onChange={(v) => set('apiKey', v.trim())}
          placeholder="AIza…"
          right={
            <button aria-label={showKey ? 'Masquer la clé' : 'Afficher la clé'} className="press grid h-9 w-9 place-items-center rounded-full bg-surface-3" onClick={() => setShowKey((x) => !x)}>
              {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />
        <div className="grid grid-cols-2 gap-2">
          <Button size="sm" icon={<ExternalLink className="h-4 w-4" />} onClick={() => openExternal('https://aistudio.google.com/apikey')}>
            Obtenir une clé
          </Button>
          <Button
            size="sm"
            variant="primary"
            loading={testing}
            disabled={!s.apiKey}
            icon={<KeyRound className="h-4 w-4" />}
            onClick={async () => {
              flush();
              setTesting(true);
              try {
                const model = await testApiKey({ ...useApp.getState().settings, ...s });
                haptic.success();
                toast(`Clé valide ✓ (réponse de ${model})`, { tone: 'success' });
                bump();
              } catch (e) {
                haptic.error();
                toast(errorMessage(e), { tone: 'error' });
              } finally {
                setTesting(false);
              }
            }}
          >
            Tester la clé
          </Button>
        </div>
        <p className="flex items-start gap-2 text-xs text-muted">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
          La clé reste uniquement sur ce téléphone (base SQLite privée). Elle n'est jamais incluse dans les sauvegardes.
        </p>
        <div className="space-y-3 border-t border-line pt-3">
          <TextField label="Modèle principal (photo d'assiette)" value={s.primaryModel} onChange={(v) => set('primaryModel', v)} />
          <TextField label="Modèle secondaire (OCR, texte, secours)" value={s.fallbackModel} onChange={(v) => set('fallbackModel', v)} />
          <Hint>Ne modifie les noms que si Google renomme ses modèles. Les quotas ne servent qu'au compteur ci-dessous.</Hint>
          <div className="grid grid-cols-2 gap-3">
            <NumberField compact label="Quota/jour principal" value={s.primaryDailyLimit} onChange={(v) => set('primaryDailyLimit', v ?? 20)} integer min={1} />
            <NumberField compact label="Quota/jour secondaire" value={s.fallbackDailyLimit} onChange={(v) => set('fallbackDailyLimit', v ?? 500)} integer min={1} />
          </div>
          <div className="num rounded-2xl bg-surface-2 px-3 py-2 text-xs text-muted">
            Aujourd'hui : {s.primaryModel} {used(s.primaryModel)?.count ?? 0}/{s.primaryDailyLimit}
            {used(s.primaryModel)?.exhausted ? ' (quota atteint)' : ''} · {s.fallbackModel} {used(s.fallbackModel)?.count ?? 0}/{s.fallbackDailyLimit}
            {used(s.fallbackModel)?.exhausted ? ' (quota atteint)' : ''}
          </div>
        </div>
      </Card>

      {/* ── Assiettes ── */}
      <SectionTitle>Analyse photo</SectionTitle>
      <Card onClick={() => push({ name: 'containers' })} className="flex items-center gap-3">
        <Ruler className="h-5 w-5 text-kcal" />
        <div className="flex-1">
          <div className="font-semibold">Mes assiettes & bols</div>
          <div className="text-xs text-muted">Circonférence au mètre ruban → échelle métrique pour l'IA</div>
        </div>
        <ChevronRight className="h-5 w-5 text-faint" />
      </Card>

      {/* ── Entraînement ── */}
      <SectionTitle>Entraînement</SectionTitle>
      <Card className="space-y-1">
        <NumberField label="Repos par défaut (séance libre)" value={s.restSeconds} onChange={(v) => set('restSeconds', v ?? 120)} suffix="s" integer min={10} max={900} />
        {isNative && (
        <Toggle
          checked={s.restNotifications}
          onChange={(v) => set('restNotifications', v)}
          label="Notification de fin de repos"
          hint="Te prévient même si l'écran est verrouillé."
        />
        )}
{isNative && <Toggle checked={s.haptics} onChange={(v) => set('haptics', v)} label="Retours haptiques" hint="Vibrations discrètes sur les actions." />}
      </Card>

      {/* ── Notifications ── */}
      {!isNative && (
        <>
          <SectionTitle>Notifications & rappels</SectionTitle>
          <Card>
            <Hint>
              Les rappels programmés (créatine, bilan du soir, pesée…) ne sont disponibles que dans l'application Android. Sur iPhone, la web app
              garde toutes les autres fonctions.
            </Hint>
          </Card>
        </>
      )}
      {isNative && (
        <>
      <SectionTitle>Notifications & rappels</SectionTitle>
      <Card className="space-y-1">
        <Hint>
          De vraies notifications sur ton téléphone, sans serveur. Elles s'adaptent à ta journée : pas de rappel créatine si tu l'as déjà cochée,
          bilan du soir avec tes kcal et protéines restantes, muscles prêts à être entraînés…
        </Hint>
        <Toggle checked={s.reminders.enabled} onChange={(v) => setR('enabled', v)} label="Activer les rappels" />
        {s.reminders.enabled && (
          <div className="divide-y divide-line border-t border-line">
            <ReminderRow label="Motivation du jour" checked={s.reminders.motivation} onToggle={(v) => setR('motivation', v)} time={s.reminders.motivationTime} onTime={(t) => setR('motivationTime', t)} />
            <ReminderRow label="Noter ma nuit" checked={s.reminders.sleep} onToggle={(v) => setR('sleep', v)} time={s.reminders.sleepTime} onTime={(t) => setR('sleepTime', t)} />
            {s.creatineEnabled && <ReminderRow label="Créatine" checked={s.reminders.creatine} onToggle={(v) => setR('creatine', v)} time={s.reminders.creatineTime} onTime={(t) => setR('creatineTime', t)} />}
            <ReminderRow label="Séance prête" checked={s.reminders.training} onToggle={(v) => setR('training', v)} time={s.reminders.trainingTime} onTime={(t) => setR('trainingTime', t)} />
            <ReminderRow label="Bilan du soir" checked={s.reminders.evening} onToggle={(v) => setR('evening', v)} time={s.reminders.eveningTime} onTime={(t) => setR('eveningTime', t)} />
            <ReminderRow label="Pesée" checked={s.reminders.weighIn} onToggle={(v) => setR('weighIn', v)} time={s.reminders.weighInTime} onTime={(t) => setR('weighInTime', t)}>
              <div className="flex gap-1 pb-3">
                {['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((d, i) => {
                  const on = s.reminders.weighInDays.includes(i);
                  return (
                    <button
                      key={i}
                      onClick={() => setR('weighInDays', on ? s.reminders.weighInDays.filter((x) => x !== i) : [...s.reminders.weighInDays, i])}
                      className={`press h-9 w-9 rounded-full text-xs font-semibold ${on ? 'bg-kcal text-black' : 'bg-surface-3 text-muted'}`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </ReminderRow>
            <ReminderRow label="Hydratation (3×/jour)" checked={s.reminders.water} onToggle={(v) => setR('water', v)}>
              {s.reminders.water && (
                <div className="grid grid-cols-3 gap-2 pb-3">
                  {s.reminders.waterTimes.map((t, i) => (
                    <input
                      key={i}
                      type="time"
                      value={t}
                      onChange={(e) => setR('waterTimes', s.reminders.waterTimes.map((x, j) => (j === i ? e.target.value : x)))}
                      className="num h-10 rounded-xl border border-line bg-surface-2 px-2 text-center text-sm outline-none"
                    />
                  ))}
                </div>
              )}
            </ReminderRow>
          </div>
        )}
        {isNative && (
          <div className="grid grid-cols-2 gap-2 pt-3">
            <Button
              size="sm"
              icon={<Bell className="h-4 w-4" />}
              onClick={async () => {
                flush();
                const ok = await ensureNotificationPermission();
                if (!ok) {
                  toast('Notifications refusées : active-les dans Paramètres Android → Applis → Forge.', { tone: 'warning' });
                  return;
                }
                try {
                  await testNotification();
                  await planReminders({ ...useApp.getState().settings, ...s });
                  const n = await pendingRemindersCount();
                  toast(`Notification envoyée ✓ · ${n} rappel${n > 1 ? 's' : ''} programmé${n > 1 ? 's' : ''} sur 7 jours`, { tone: 'success' });
                } catch (e) {
                  toast(`Échec de la notification : ${errorMessage(e)}`, { tone: 'error' });
                }
              }}
            >
              Tester
            </Button>
            <Button
              size="sm"
              variant={exact ? 'secondary' : 'primary'}
              disabled={exact === true}
              onClick={async () => {
                const ok = await requestExactAlarms();
                setExact(ok);
                if (ok) await planReminders({ ...useApp.getState().settings, ...s });
              }}
            >
              {exact ? 'Chrono précis ✓' : 'Chrono précis'}
            </Button>
          </div>
        )}
        {isNative && (
          <p className="pt-2 text-xs leading-relaxed text-muted">
            « Chrono précis » autorise Android à déclencher les alarmes à l'heure exacte : la fin de repos tombe à la seconde près et les rappels à
            la minute près. Sans lui, Android peut les retarder de quelques minutes pour économiser la batterie.
          </p>
        )}
      </Card>

        </>
      )}

      {/* ── Sauvegardes ── */}
      <SectionTitle>Sauvegardes</SectionTitle>
      <Card className="space-y-3">
        <div className="flex items-start gap-2 text-xs text-muted">
          <FolderOpen className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {isNative ? (
              <>
                Dossier : <span className="text-ink">Documents/{BACKUP_DIR}/</span> — il survit à la désinstallation de l'app.
              </>
            ) : (
              <>
                Sur iPhone : touche <span className="text-ink">Exporter</span> puis « Enregistrer dans Fichiers » (iCloud Drive). Pas de sauvegarde
                automatique dans la web app : fais-en une par semaine.
                {s.lastManualBackup ? ` Dernière : ${relativeDayLabel(s.lastManualBackup).toLowerCase()}.` : ' Aucune pour l\u2019instant.'}
              </>
            )}
          </span>
        </div>
        {isNative && (
        <Toggle
          checked={s.autoBackup}
          onChange={(v) => set('autoBackup', v)}
          label="Sauvegarde automatique quotidienne"
          hint={
            s.lastBackupError
              ? `⚠ Dernière erreur : ${s.lastBackupError}`
              : s.lastAutoBackup
                ? `Dernière : ${relativeDayLabel(s.lastAutoBackup).toLowerCase()} · ${backups?.length ?? 0} fichier(s) dans le dossier`
                : "Silencieuse, à l'ouverture de l'app (1 fois par jour)."
          }
        />
        )}
        {isNative && <NumberField compact label="Sauvegardes automatiques conservées" value={s.backupKeep} onChange={(v) => set('backupKeep', v ?? 14)} integer min={1} max={90} />}
        <div className="border-t border-line pt-2">
          <Toggle checked={withPhotos} onChange={setWithPhotos} label="Inclure les photos de progression" hint="Fichier plus lourd, mais restauration complète." />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="primary"
            loading={exporting}
            icon={<Download className="h-4 w-4" />}
            onClick={async () => {
              setExporting(true);
              try {
                const r = await exportBackup(withPhotos);
                setLastExport(r.uri);
                set('lastManualBackup', todayKey());
                haptic.success();
                toast(`Sauvegarde créée : ${r.filename} (${fmtInt(r.bytes / 1024)} Ko)`, { tone: 'success' });
                bump();
              } catch (e) {
                toast(errorMessage(e), { tone: 'error' });
              } finally {
                setExporting(false);
              }
            }}
          >
            Exporter
          </Button>
          <Button icon={<Upload className="h-4 w-4" />} onClick={() => fileInput.current?.click()}>
            Importer
          </Button>
        </div>
        {isNative && (lastExport || (backups?.length ?? 0) > 0) && (
          <Button
            full
            size="sm"
            icon={<Share2 className="h-4 w-4" />}
            onClick={async () => {
              try {
                const uri = lastExport ?? (await backupUri(backups![0].name));
                await shareBackup(uri);
              } catch (e) {
                toast(errorMessage(e), { tone: 'error' });
              }
            }}
          >
            Envoyer la dernière sauvegarde (Drive, mail…)
          </Button>
        )}
        <input
          ref={fileInput}
          type="file"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const ok = await confirmAction({
              title: 'Remplacer toutes les données ?',
              message: `Le contenu de « ${file.name} » va remplacer intégralement les données actuelles (repas, séances, sommeil…). Ta clé API est conservée.`,
              confirmLabel: 'Remplacer mes données',
              danger: true,
            });
            if (!ok) return;
            try {
              const text = await file.text();
              const r = await importBackup(text, s.apiKey);
              const fresh = await loadSettings();
              setReady(fresh);
              setLocal(fresh);
              bump();
              haptic.success();
              toast(`Restauré : ${r.entries} aliments sur ${r.days} jours, ${r.workouts} séances${r.photos ? `, ${r.photos} photos` : ''}`, {
                tone: 'success',
              });
            } catch (err) {
              haptic.error();
              toast(errorMessage(err), { tone: 'error' });
            }
          }}
        />
      </Card>

      {/* ── Divers ── */}
      <SectionTitle>Application</SectionTitle>
      <Card className="space-y-3">
        <Button full onClick={() => update({ onboarded: false })}>
          Revoir l'introduction
        </Button>
        <p className="text-center text-xs leading-relaxed text-faint">
          Forge 1.3 · 100 % local · Données : base SQLite privée de l'app
          <br />
          IA : Google AI Studio (ta clé) · Produits : Open Food Facts (ODbL)
        </p>
      </Card>
    </Screen>
  );
}
