import { useEffect, useState } from 'react';
import { Camera, Image as ImageIcon, RefreshCw, Ruler, Sparkles } from 'lucide-react';
import type { FoodDraft } from '../../types';
import { useApp, type AddTarget } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { getContainers, containerGeometry, matchContainer } from '../../db/catalog';
import { pickPhoto, type PhotoSource } from '../../lib/camera';
import { compressImage, type CompressedImage } from '../../lib/image';
import { analyzePlate, type MealAnalysis } from '../../lib/gemini';
import { errorMessage, isUserCancel } from '../../lib/platform';
import { haptic } from '../../lib/haptics';
import { fmt1, fmtInt } from '../../lib/format';
import { Button, Chip, Screen, TextField, Card, Spinner } from '../../components/ui';
import { DraftEditor, MicButton, SaveFooter, TargetBar } from '../../components/food';
import { FavoriteSheet } from '../../components/entry';
import { saveDraftsAndClose } from '../../services/foodActions';

type Step = 'setup' | 'analyzing' | 'review';

export function AddPhoto({ target: initial }: { target: AddTarget }) {
  const settings = useApp((s) => s.settings);
  const push = useApp((s) => s.push);
  const [target, setTarget] = useState(initial);
  const [step, setStep] = useState<Step>('setup');
  const [prep, setPrep] = useState('');
  const [containerId, setContainerId] = useState<string | null>(settings.defaultContainerId);
  const [img, setImg] = useState<CompressedImage | null>(null);
  const [result, setResult] = useState<MealAnalysis | null>(null);
  const [drafts, setDrafts] = useState<FoodDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [fav, setFav] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  const { data: containers } = useQuery(getContainers, []);
  useEffect(() => {
    if (containers && containerId !== 'none' && !containers.some((c) => c.id === containerId)) {
      setContainerId(containers[0]?.id ?? 'none');
    }
  }, [containers, containerId]);
  const container = containers?.find((c) => c.id === containerId) ?? null;
  const [manualContainer, setManualContainer] = useState(false);
  // « …dans mon assiette creuse » dans la description → sélection automatique
  useEffect(() => {
    if (manualContainer || !containers || !prep.trim()) return;
    const found = matchContainer(prep, containers);
    if (found) setContainerId(found.id);
  }, [prep, containers, manualContainer]);

  useEffect(() => {
    if (step !== 'analyzing') return;
    const t0 = Date.now();
    const iv = setInterval(() => setElapsed((Date.now() - t0) / 1000), 100);
    return () => clearInterval(iv);
  }, [step]);

  const analyze = async (image: CompressedImage) => {
    setError(null);
    setStep('analyzing');
    try {
      const r = await analyzePlate(settings, image.base64, container, prep);
      haptic.success();
      setResult(r);
      setDrafts(r.items);
      setStep('review');
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
      setStep('setup');
    }
  };

  const shoot = async (source: PhotoSource) => {
    try {
      const path = await pickPhoto(source);
      if (!path) return;
      const c = await compressImage(path, 1024, 250_000);
      setImg(c);
      await analyze(c);
    } catch (e) {
      if (!isUserCancel(e)) setError(errorMessage(e));
    }
  };

  return (
    <Screen
      title="Photo de l'assiette"
      subtitle={step === 'review' && result?.model ? `Analysé par ${result.model}${result.fellBack ? ' (secours)' : ''}` : undefined}
      footer={
        step === 'review' ? (
          <SaveFooter
            drafts={drafts}
            target={target}
            saving={saving}
            onFavorite={() => setFav(true)}
            onSave={async () => {
              setSaving(true);
              await saveDraftsAndClose(target, drafts, 'photo');
              setSaving(false);
            }}
          />
        ) : undefined
      }
    >
      <TargetBar target={target} onChange={setTarget} />

      {step === 'setup' && (
        <div className="space-y-5 pt-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-muted">Contenant (échelle métrique)</span>
              <button className="press flex items-center gap-1 text-xs font-semibold text-kcal" onClick={() => push({ name: 'containers' })}>
                <Ruler className="h-3.5 w-3.5" /> Gérer
              </button>
            </div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {(containers ?? []).map((c) => (
                <Chip
                  key={c.id}
                  active={c.id === containerId}
                  onClick={() => {
                    setManualContainer(true);
                    setContainerId(c.id);
                  }}
                >
                  {c.name.replace(' (exemple)', '')} · ⌀ {fmt1(containerGeometry(c).diameter)} cm
                </Chip>
              ))}
              <Chip
                active={containerId === 'none'}
                onClick={() => {
                  setManualContainer(true);
                  setContainerId('none');
                }}
              >
                Sans référence
              </Chip>
            </div>
          </div>

          <TextField
            label="Préparation / calories cachées (optionnel)"
            multiline
            value={prep}
            onChange={setPrep}
            placeholder="Ex. cuit dans 1 c. à soupe d'huile d'olive, noisette de beurre, sauce crème…"
            right={<MicButton onText={(t) => setPrep((p) => (p ? `${p} ${t}` : t))} prompt="Décris la cuisson…" />}
          />

          {error && (
            <Card className="border-danger/30 bg-danger/10 text-sm text-danger">
              {error}
              {img && (
                <Button size="sm" className="mt-3" icon={<RefreshCw className="h-4 w-4" />} onClick={() => analyze(img)}>
                  Relancer l'analyse
                </Button>
              )}
            </Card>
          )}

          {img && !error && <img src={img.dataUrl} alt="" className="w-full rounded-3xl object-cover" />}

          <div className="space-y-3">
            <Button variant="accent" size="lg" full icon={<Camera className="h-5 w-5" />} onClick={() => shoot('camera')}>
              Prendre la photo
            </Button>
            <Button full icon={<ImageIcon className="h-5 w-5" />} onClick={() => shoot('gallery')}>
              Choisir dans la galerie
            </Button>
          </div>
          <p className="text-center text-xs leading-relaxed text-faint">
            Astuce : photo prise bien au-dessus, assiette entière visible. Tes valeurs de circonférence servent de règle à l'IA.
          </p>
        </div>
      )}

      {step === 'analyzing' && (
        <div className="pt-4">
          <div className="relative overflow-hidden rounded-3xl">
            {img && <img src={img.dataUrl} alt="" className="w-full object-cover opacity-60" />}
            <div className="absolute inset-0 grid place-items-center bg-black/30">
              <div className="flex flex-col items-center gap-3">
                <Sparkles className="h-8 w-8 animate-pulse text-kcal" />
                <div className="text-lg font-semibold">Analyse en cours…</div>
                <div className="num text-sm text-muted">
                  {fmt1(elapsed)} s · {img ? `${fmtInt(img.bytes / 1000)} Ko envoyés` : ''}
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-center gap-2 text-sm text-muted">
            <Spinner className="h-4 w-4" />
            Identification des aliments et estimation des grammages
          </div>
        </div>
      )}

      {step === 'review' && result && (
        <div className="space-y-4 pt-4">
          <div className="flex gap-3">
            {img && <img src={img.dataUrl} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" />}
            <div className="min-w-0">
              <div className="font-semibold">{result.dish || 'Repas détecté'}</div>
              {result.notes && <p className="mt-1 text-xs leading-relaxed text-muted">{result.notes}</p>}
              {result.fellBack && (
                <p className="mt-1 text-xs text-off">Quota du modèle principal atteint : modèle de secours utilisé.</p>
              )}
            </div>
          </div>
          <p className="text-xs text-muted">Corrige un nom ou un poids : les calories se recalculent instantanément.</p>
          <DraftEditor drafts={drafts} onChange={setDrafts} />
          <Button full variant="ghost" icon={<Camera className="h-4 w-4" />} onClick={() => setStep('setup')}>
            Reprendre une photo
          </Button>
        </div>
      )}

      <FavoriteSheet open={fav} drafts={drafts} defaultName={result?.dish || 'Repas'} onClose={() => setFav(false)} />
    </Screen>
  );
}
