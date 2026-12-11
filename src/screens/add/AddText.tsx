import { useEffect, useState } from 'react';
import { Mic, Ruler, Sparkles } from 'lucide-react';
import type { FoodDraft } from '../../types';
import { useApp, type AddTarget } from '../../store/app';
import { useQuery } from '../../hooks/useQuery';
import { containerGeometry, getContainers, matchContainer } from '../../db/catalog';
import { fmt1 } from '../../lib/format';
import { analyzeText, type MealAnalysis } from '../../lib/gemini';
import { dictate } from '../../lib/speech';
import { errorMessage, isUserCancel } from '../../lib/platform';
import { haptic } from '../../lib/haptics';
import { Button, Card, Chip, Screen, Spinner, TextField } from '../../components/ui';
import { DraftEditor, SaveFooter, TargetBar } from '../../components/food';
import { FavoriteSheet } from '../../components/entry';
import { saveDraftsAndClose } from '../../services/foodActions';

const EXAMPLES = [
  '1 shaker whey + 250 ml lait demi-écrémé',
  '2 œufs au plat et 2 tranches de pain complet',
  '150 g de poulet, 200 g de riz basmati cuit, brocolis',
  'Skyr 150 g avec 1 banane et 20 g de flocons d’avoine',
  'Dans mon assiette creuse : riz blanc et chili con carne en conserve, pas tout à fait pleine',
];

const FILLS: { v: number | null; l: string }[] = [
  { v: null, l: 'Non précisé' },
  { v: 0.25, l: '¼' },
  { v: 0.5, l: '½' },
  { v: 0.75, l: '¾' },
  { v: 1, l: 'Pleine' },
];

export function AddText({ target: initial }: { target: AddTarget }) {
  const settings = useApp((s) => s.settings);
  const [target, setTarget] = useState(initial);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<MealAnalysis | null>(null);
  const [drafts, setDrafts] = useState<FoodDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [fav, setFav] = useState(false);
  const [saving, setSaving] = useState(false);
  // Contenant : 'none' = aucun ; sinon id. `manual` = choisi à la main (désactive la détection auto).
  const [containerId, setContainerId] = useState<string>('none');
  const [manual, setManual] = useState(false);
  const [fill, setFill] = useState<number | null>(null);
  const { data: containers } = useQuery(getContainers, []);
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now();
    setElapsed(0);
    const iv = setInterval(() => setElapsed((Date.now() - t0) / 1000), 250);
    return () => clearInterval(iv);
  }, [busy]);
  const container = containers?.find((c) => c.id === containerId) ?? null;

  // Détection automatique : « dans mon assiette creuse » sélectionne le bon contenant
  useEffect(() => {
    if (manual || !containers) return;
    const found = matchContainer(text, containers);
    setContainerId(found?.id ?? 'none');
  }, [text, containers, manual]);

  const run = async (t = text) => {
    if (!t.trim()) return;
    setError(null);
    setBusy(true);
    try {
      const auto = !manual && containers ? matchContainer(t, containers) : null;
      const c = manual ? container : auto;
      const r = await analyzeText(settings, t, c, c ? fill : null);
      haptic.success();
      setRes(r);
      setDrafts(r.items);
    } catch (e) {
      haptic.error();
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const voice = async () => {
    try {
      const t = await dictate('Que as-tu mangé ?');
      if (t) {
        setText(t);
        await run(t);
      }
    } catch (e) {
      if (!isUserCancel(e)) setError(errorMessage(e));
    }
  };

  return (
    <Screen
      title="Texte ou voix"
      subtitle={res ? `Analysé par ${res.model}${res.fellBack ? ' (secours)' : ''}` : undefined}
      footer={
        res ? (
          <SaveFooter
            drafts={drafts}
            target={target}
            saving={saving}
            onFavorite={() => setFav(true)}
            onSave={async () => {
              setSaving(true);
              await saveDraftsAndClose(target, drafts, 'text');
              setSaving(false);
            }}
          />
        ) : undefined
      }
    >
      <TargetBar target={target} onChange={setTarget} />
      <div className="space-y-4 pt-4">
        <TextField
          label="Décris ce que tu as mangé"
          multiline
          value={text}
          onChange={setText}
          placeholder="Ex. 1 shaker whey + 250 ml lait demi-écrémé et 2 œufs au plat"
        />
        {(containers?.length ?? 0) > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <Ruler className="h-3.5 w-3.5" /> Contenant {container && !manual ? '(détecté dans ta phrase)' : '(optionnel)'}
            </div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              <Chip
                active={containerId === 'none'}
                onClick={() => {
                  setManual(true);
                  setContainerId('none');
                }}
              >
                Aucun
              </Chip>
              {containers!.map((c) => (
                <Chip
                  key={c.id}
                  active={c.id === containerId}
                  onClick={() => {
                    setManual(true);
                    setContainerId(c.id);
                  }}
                >
                  {c.name.replace(' (exemple)', '')} · ⌀ {fmt1(containerGeometry(c).diameter)}
                </Chip>
              ))}
            </div>
            {container && (
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
                <span className="shrink-0 text-xs text-muted">Remplissage</span>
                {FILLS.map((f) => (
                  <Chip key={f.l} active={fill === f.v} onClick={() => setFill(f.v)}>
                    {f.l}
                  </Chip>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="grid grid-cols-[auto_1fr] gap-3">
          <Button size="lg" icon={<Mic className="h-5 w-5" />} onClick={voice} aria-label="Dicter">
            Dicter
          </Button>
          <Button size="lg" variant="accent" loading={busy} disabled={!text.trim()} icon={<Sparkles className="h-5 w-5" />} onClick={() => run()}>
            Analyser
          </Button>
        </div>
        {busy && (
          <Card className="flex items-center gap-3">
            <Spinner />
            <div className="min-w-0 flex-1 text-sm">
              <div>
                Analyse en cours… <span className="num text-muted">{Math.floor(elapsed)} s</span>
              </div>
              <div className="text-xs text-muted">
                {elapsed < 12 ? 'Décomposition des aliments et quantités' : elapsed < 45 ? 'Serveurs Google un peu lents\u2026 Au-delà de 45 s, l\u2019app bascule toute seule sur l\u2019autre modèle.' : 'Deuxième modèle en cours d\u2019analyse\u2026'}
              </div>
            </div>
          </Card>
        )}
        {error && <Card className="border-danger/30 bg-danger/10 text-sm text-danger">{error}</Card>}

        {!res && !busy && (
          <div>
            <div className="mb-2 text-xs font-medium text-muted">Exemples</div>
            <div className="space-y-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setText(ex)}
                  className="press block w-full rounded-2xl border border-line bg-surface px-4 py-3 text-left text-sm text-muted"
                >
                  « {ex} »
                </button>
              ))}
            </div>
          </div>
        )}

        {res && (
          <>
            <p className="text-xs text-muted">Ajuste les quantités si besoin : les macros suivent en direct.</p>
            <DraftEditor drafts={drafts} onChange={setDrafts} />
          </>
        )}
      </div>
      <FavoriteSheet open={fav} drafts={drafts} defaultName={res?.dish || text.slice(0, 40)} onClose={() => setFav(false)} />
    </Screen>
  );
}
