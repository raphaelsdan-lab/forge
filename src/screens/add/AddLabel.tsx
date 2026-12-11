import { useState } from 'react';
import { Camera, Image as ImageIcon } from 'lucide-react';
import type { FoodDraft } from '../../types';
import { useApp, type AddTarget } from '../../store/app';
import { pickPhoto, type PhotoSource } from '../../lib/camera';
import { compressImage, type CompressedImage } from '../../lib/image';
import { analyzeLabel, type LabelAnalysis } from '../../lib/gemini';
import { errorMessage, isUserCancel } from '../../lib/platform';
import { haptic } from '../../lib/haptics';
import { fmtInt } from '../../lib/format';
import { Button, Card, Chip, Screen, Spinner, TextField } from '../../components/ui';
import { DraftEditor, SaveFooter, TargetBar } from '../../components/food';
import { FavoriteSheet } from '../../components/entry';
import { saveDraftsAndClose } from '../../services/foodActions';

export function AddLabel({ target: initial }: { target: AddTarget }) {
  const settings = useApp((s) => s.settings);
  const [target, setTarget] = useState(initial);
  const [hint, setHint] = useState('');
  const [img, setImg] = useState<CompressedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<LabelAnalysis | null>(null);
  const [drafts, setDrafts] = useState<FoodDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fav, setFav] = useState(false);
  const [saving, setSaving] = useState(false);

  const run = async (source: PhotoSource) => {
    setError(null);
    try {
      const path = await pickPhoto(source);
      if (!path) return;
      // Plus de détails pour la lecture de petits caractères
      const c = await compressImage(path, 1400, 300_000);
      setImg(c);
      setBusy(true);
      const r = await analyzeLabel(settings, c.base64, hint);
      haptic.success();
      setRes(r);
      setDrafts([r.draft]);
    } catch (e) {
      if (!isUserCancel(e)) {
        haptic.error();
        setError(errorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const d = drafts[0];

  return (
    <Screen
      title="Étiquette nutritionnelle"
      subtitle={res ? `Lu par ${res.model}${res.fellBack ? ' (secours)' : ''}` : undefined}
      footer={
        res && drafts.length ? (
          <SaveFooter
            drafts={drafts}
            target={target}
            saving={saving}
            onFavorite={() => setFav(true)}
            onSave={async () => {
              setSaving(true);
              await saveDraftsAndClose(target, drafts, 'label');
              setSaving(false);
            }}
          />
        ) : undefined
      }
    >
      <TargetBar target={target} onChange={setTarget} />
      <div className="space-y-4 pt-4">
        {!res && (
          <>
            <TextField
              label="Quantité consommée (optionnel)"
              value={hint}
              onChange={setHint}
              placeholder="Ex. 35 g, 250 ml, 1 portion, 2 biscuits"
            />
            <p className="text-xs text-muted">
              Photographie le tableau « Valeurs nutritionnelles » au dos du paquet, bien à plat et sans reflet.
            </p>
          </>
        )}

        {busy && (
          <Card className="flex items-center gap-3">
            <Spinner />
            <span className="text-sm">Lecture du tableau…</span>
          </Card>
        )}
        {error && <Card className="border-danger/30 bg-danger/10 text-sm text-danger">{error}</Card>}

        {img && <img src={img.dataUrl} alt="" className="max-h-56 w-full rounded-3xl object-contain bg-surface" />}

        {res && d && (
          <>
            {res.packageSize && (
              <div className="no-scrollbar flex gap-2 overflow-x-auto">
                {[
                  { q: res.packageSize, l: `Produit entier (${fmtInt(res.packageSize)} ${d.unit})` },
                  { q: Math.round(res.packageSize / 2), l: `½ (${fmtInt(res.packageSize / 2)})` },
                  { q: Math.round(res.packageSize / 3), l: `⅓ (${fmtInt(res.packageSize / 3)})` },
                  { q: Math.round(res.packageSize / 4), l: `¼ (${fmtInt(res.packageSize / 4)})` },
                ].map((f) => (
                  <Chip key={f.l} active={d.qty === f.q} onClick={() => setDrafts([{ ...d, qty: f.q }])}>
                    {f.l}
                  </Chip>
                ))}
              </div>
            )}
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {[res.servingSize, 30, 50, 100, 200, 250]
                .filter((x, i, a): x is number => !!x && a.indexOf(x) === i)
                .map((q) => (
                  <Chip key={q} active={d.qty === q} onClick={() => setDrafts([{ ...d, qty: q }])}>
                    {q === res.servingSize ? `1 portion (${fmtInt(q)} ${d.unit})` : `${q} ${d.unit}`}
                  </Chip>
                ))}
            </div>
            <DraftEditor drafts={drafts} onChange={setDrafts} />
          </>
        )}

        {!busy && (
          <div className="space-y-3 pt-1">
            <Button variant={res ? 'secondary' : 'accent'} size="lg" full icon={<Camera className="h-5 w-5" />} onClick={() => run('camera')}>
              {res ? 'Scanner une autre étiquette' : "Photographier l'étiquette"}
            </Button>
            {!res && (
              <Button full icon={<ImageIcon className="h-5 w-5" />} onClick={() => run('gallery')}>
                Depuis la galerie
              </Button>
            )}
          </div>
        )}
      </div>
      <FavoriteSheet open={fav} drafts={drafts} defaultName={d?.name ?? ''} onClose={() => setFav(false)} />
    </Screen>
  );
}
