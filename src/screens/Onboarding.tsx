import { useState } from 'react';
import { Activity, ExternalLink, Flame, KeyRound, Ruler, Sparkles, Target } from 'lucide-react';
import { ActivityFields, IdentityFields, NeedsPreview, pickProfile, type ProfileDraft } from '../components/ProfileForm';
import { computeNeeds, profileFromSettings } from '../lib/needs';
import { saveWeight } from '../db/body';
import { todayKey } from '../lib/dates';
import { useApp } from '../store/app';
import { getContainers, saveContainer } from '../db/catalog';
import { testApiKey } from '../lib/gemini';
import { errorMessage } from '../lib/platform';
import { haptic } from '../lib/haptics';
import { fmt1 } from '../lib/format';
import { Button, NumberField, TextField, cx } from '../components/ui';
import { openExternal } from './settings/Settings';
import { ensureNotificationPermission } from '../lib/notifications';
import { planReminders } from '../services/reminders';

export function Onboarding() {
  const settings = useApp((s) => s.settings);
  const update = useApp((s) => s.updateSettings);
  const toast = useApp((s) => s.toast);
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<ProfileDraft>(pickProfile(settings));
  const profileComplete = !!(profile.sex && profile.age && profile.heightCm && profile.weightKg);

  const applyNeeds = async () => {
    const p = profileFromSettings({ ...settings, ...profile });
    const patch: Partial<typeof settings> = { ...profile };
    if (p) {
      const n = computeNeeds(p);
      Object.assign(patch, {
        kcalGoal: n.kcal,
        proteinGoal: n.protein,
        carbsGoal: n.carbs,
        fatGoal: n.fat,
        waterGoalMl: n.waterMl,
      });
    }
    if (!profile.creatineEnabled) patch.reminders = { ...settings.reminders, creatine: false };
    await update(patch);
    // Première pesée enregistrée automatiquement
    if (profile.weightKg) await saveWeight(todayKey(), profile.weightKg).catch(() => undefined);
    next();
  };
  const [key, setKey] = useState(settings.apiKey);
  const [testing, setTesting] = useState(false);
  const [circ, setCirc] = useState<number | null>(null);

  const next = () => {
    haptic.tap();
    setStep((s) => s + 1);
  };

  const finish = async () => {
    if (circ && circ >= 10) {
      const list = await getContainers();
      const plate = list.find((c) => c.kind === 'plate');
      const id = await saveContainer({ id: plate?.id, name: 'Mon assiette', kind: 'plate', circumferenceCm: circ, depthCm: null });
      await update({ defaultContainerId: id });
    }
    haptic.success();
    await update({ onboarded: true });
    // Rappels (sommeil, créatine, bilan du soir…) : on demande l'autorisation une seule fois
    await ensureNotificationPermission();
    await update({ notifAsked: true });
    void planReminders(useApp.getState().settings);
  };

  return (
    <div className="pt-safe pb-safe fixed inset-0 z-40 flex flex-col bg-bg px-6">
      <div className="flex gap-1.5 pt-6">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={cx('h-1 flex-1 rounded-full transition-colors', i <= step ? 'bg-kcal' : 'bg-surface-3')} />
        ))}
      </div>

      <div className="scroll-y flex-1 pt-10">
        {step === 0 && (
          <div className="animate-fade-in space-y-6">
            <Flame className="h-10 w-10 text-kcal" />
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Bienvenue sur Forge</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                Nutrition, sport, sommeil et récupération : tout reste sur ton téléphone. Commençons par ton profil pour calculer tes besoins.
              </p>
            </div>
            <IdentityFields v={profile} onChange={(p) => setProfile((x) => ({ ...x, ...p }))} />
          </div>
        )}

        {step === 1 && (
          <div className="animate-fade-in space-y-6">
            <Activity className="h-10 w-10 text-coral" />
            <h1 className="text-3xl font-bold tracking-tight">Ton activité</h1>
            <ActivityFields v={profile} onChange={(p) => setProfile((x) => ({ ...x, ...p }))} />
          </div>
        )}

        {step === 2 && (
          <div className="animate-fade-in space-y-6">
            <Target className="h-10 w-10 text-protein" />
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Tes objectifs</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">Calculés pour toi. Tu pourras tout ajuster dans Réglages → Profil.</p>
            </div>
            <NeedsPreview v={profile} settings={settings} />
          </div>
        )}

        {step === 3 && (
          <div className="animate-fade-in space-y-6">
            <Sparkles className="h-10 w-10 text-protein" />
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Ta clé IA gratuite</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                L'analyse photo, la lecture d'étiquettes et la saisie vocale utilisent Gemini via Google AI Studio, gratuitement, directement depuis le
                téléphone.
              </p>
            </div>
            <ol className="space-y-2 text-sm text-muted">
              <li>1. Ouvre AI Studio et connecte-toi avec ton compte Google.</li>
              <li>2. Touche « Create API key », puis copie la clé (AIza…).</li>
              <li>3. Colle-la ci-dessous.</li>
            </ol>
            <Button full icon={<ExternalLink className="h-4 w-4" />} onClick={() => openExternal('https://aistudio.google.com/apikey')}>
              Ouvrir Google AI Studio
            </Button>
            <TextField label="Clé API" value={key} onChange={(v) => setKey(v.trim())} placeholder="AIza…" />
            <Button
              full
              variant="primary"
              loading={testing}
              disabled={!key}
              icon={<KeyRound className="h-4 w-4" />}
              onClick={async () => {
                setTesting(true);
                try {
                  await update({ apiKey: key });
                  const m = await testApiKey({ ...useApp.getState().settings, apiKey: key });
                  haptic.success();
                  toast(`Clé valide ✓ (${m})`, { tone: 'success' });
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
        )}

        {step === 4 && (
          <div className="animate-fade-in space-y-6">
            <Ruler className="h-10 w-10 text-carbs" />
            <div>
              <h1 className="text-3xl font-bold tracking-tight">Mesure ton assiette</h1>
              <p className="mt-2 text-[15px] leading-relaxed text-muted">
                Avec un mètre ruban, fais le tour du bord de ton assiette habituelle. Cette mesure sert de règle à l'IA pour estimer les grammages.
              </p>
            </div>
            <NumberField label="Circonférence" value={circ} onChange={setCirc} suffix="cm" placeholder="ex. 85" />
            {circ && circ >= 10 ? (
              <p className="num text-sm text-muted">
                Diamètre réel : <span className="font-semibold text-ink">{fmt1(circ / Math.PI)} cm</span>
              </p>
            ) : (
              <p className="text-xs text-faint">Tu pourras ajouter d'autres assiettes et bols plus tard.</p>
            )}
          </div>
        )}
      </div>

      <div className="space-y-2 pt-4 pb-6">
        {step === 0 && (
          <Button variant="accent" size="lg" full disabled={!profileComplete} onClick={next}>
            Continuer
          </Button>
        )}
        {step === 0 && !profileComplete && (
          <Button variant="ghost" full onClick={() => setStep(3)}>
            Passer (objectifs par défaut : 2 000 kcal, 155 g de protéines)
          </Button>
        )}
        {step === 1 && (
          <Button variant="accent" size="lg" full onClick={next}>
            Calculer mes besoins
          </Button>
        )}
        {step === 2 && (
          <Button variant="accent" size="lg" full onClick={applyNeeds}>
            Valider ces objectifs
          </Button>
        )}
        {step === 3 && (
          <>
            <Button
              variant="accent"
              size="lg"
              full
              onClick={async () => {
                await update({ apiKey: key });
                next();
              }}
            >
              Continuer
            </Button>
            {!key && (
              <Button variant="ghost" full onClick={next}>
                Plus tard
              </Button>
            )}
          </>
        )}
        {step === 4 && (
          <>
            <Button variant="accent" size="lg" full onClick={finish}>
              Commencer
            </Button>
            {!circ && (
              <Button variant="ghost" full onClick={finish}>
                Passer cette étape
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
