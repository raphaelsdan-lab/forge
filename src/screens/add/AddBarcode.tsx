import { useCallback, useEffect, useRef, useState } from 'react';
import { ScanBarcode, Search, Tag, Keyboard } from 'lucide-react';
import type { FoodDraft, Product } from '../../types';
import { useApp, type AddTarget } from '../../store/app';
import { scanBarcode, scannerAvailable } from '../../lib/scanner';
import { isNative } from '../../lib/platform';
import { WebScanner } from '../../components/WebScanner';

const canScan = scannerAvailable || (typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia);
import { lookupBarcode } from '../../lib/openfoodfacts';
import { errorMessage, isUserCancel } from '../../lib/platform';
import { haptic } from '../../lib/haptics';
import { makeDraft, macrosOf } from '../../lib/nutrition';
import { fmtInt, fmtG } from '../../lib/format';
import { Button, Card, Chip, NumberField, Screen, Spinner, TextField } from '../../components/ui';
import { SaveFooter, TargetBar, MacroLine } from '../../components/food';
import { FavoriteSheet } from '../../components/entry';
import { saveDraftsAndClose } from '../../services/foodActions';

type State =
  | { k: 'idle' }
  | { k: 'scanning'; installPct: number | null }
  | { k: 'loading'; code: string }
  | { k: 'found'; product: Product; fromCache: boolean }
  | { k: 'missing'; code: string; reason: string };

export function AddBarcode({ target: initial }: { target: AddTarget }) {
  const replaceTop = useApp((s) => s.replaceTop);
  const [target, setTarget] = useState(initial);
  const [state, setState] = useState<State>({ k: 'idle' });
  const [manualCode, setManualCode] = useState('');
  const [draft, setDraft] = useState<FoodDraft | null>(null);
  const [fav, setFav] = useState(false);
  const [saving, setSaving] = useState(false);
  const autoStarted = useRef(false);

  const lookup = async (code: string) => {
    const clean = code.replace(/\D/g, '');
    if (clean.length < 6) {
      setState({ k: 'missing', code, reason: 'Code-barres trop court.' });
      return;
    }
    setState({ k: 'loading', code: clean });
    const r = await lookupBarcode(clean);
    if (r.status === 'found') {
      haptic.success();
      const p = r.product;
      setDraft(
        makeDraft({
          name: p.brand ? `${p.name} (${p.brand})` : p.name,
          qty: p.servingQty ?? p.packageQty ?? 100,
          unit: p.unit,
          kcal100: p.kcal100,
          p100: p.p100,
          c100: p.c100,
          f100: p.f100,
        }),
      );
      setState({ k: 'found', product: p, fromCache: r.fromCache });
    } else {
      haptic.warning();
      setState({
        k: 'missing',
        code: clean,
        reason:
          r.status === 'not_found'
            ? "Produit absent d'Open Food Facts."
            : r.status === 'no_nutrition'
              ? `« ${r.product.name} » trouvé, mais sans valeurs nutritionnelles.`
              : `Hors-ligne : ${r.message}`,
      });
    }
  };

  const [webScan, setWebScan] = useState(false);
  const onWebResult = useCallback((code: string) => {
    setWebScan(false);
    void lookup(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scan = async () => {
    if (!isNative) {
      setWebScan(true);
      return;
    }
    setState({ k: 'scanning', installPct: null });
    try {
      const code = await scanBarcode((pct) => setState({ k: 'scanning', installPct: pct }));
      if (!code) {
        setState({ k: 'idle' });
        return;
      }
      await lookup(code);
    } catch (e) {
      if (isUserCancel(e)) setState({ k: 'idle' });
      else setState({ k: 'missing', code: '', reason: errorMessage(e) });
    }
  };

  useEffect(() => {
    if (canScan && !autoStarted.current) {
      autoStarted.current = true;
      void scan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const p = state.k === 'found' ? state.product : null;
  const m = draft ? macrosOf(draft) : null;
  // Raccourcis : produit entier et fractions (canette, bouteille, paquet…), portion, puis grammages ronds
  const pkg = p?.packageQty ?? null;
  const fractions: { q: number; l: string }[] = pkg
    ? [
        { q: pkg, l: `Produit entier (${fmtInt(pkg)} ${p!.unit})` },
        { q: Math.round((pkg * 3) / 4), l: `¾ (${fmtInt((pkg * 3) / 4)})` },
        { q: Math.round(pkg / 2), l: `½ (${fmtInt(pkg / 2)})` },
        { q: Math.round(pkg / 3), l: `⅓ (${fmtInt(pkg / 3)})` },
        { q: Math.round(pkg / 4), l: `¼ (${fmtInt(pkg / 4)})` },
      ]
    : [];
  const quick = p
    ? [...new Set([p.servingQty, 30, 50, 100, 150, 200, 250].filter((x): x is number => !!x && !fractions.some((f) => f.q === x)))]
    : [];

  return (
    <Screen
      title="Code-barres"
      footer={
        draft && p ? (
          <SaveFooter
            drafts={[draft]}
            target={target}
            saving={saving}
            onFavorite={() => setFav(true)}
            onSave={async () => {
              setSaving(true);
              await saveDraftsAndClose(target, [draft], 'barcode');
              setSaving(false);
            }}
          />
        ) : undefined
      }
    >
      <TargetBar target={target} onChange={setTarget} />
      <div className="space-y-4 pt-4">
        {state.k === 'scanning' && (
          <Card className="flex items-center gap-3">
            <Spinner />
            <span className="text-sm">
              {state.installPct != null
                ? `Installation du module de scan Google… ${fmtInt(state.installPct)} %`
                : 'Scanner ouvert…'}
            </span>
          </Card>
        )}
        {state.k === 'loading' && (
          <Card className="flex items-center gap-3">
            <Spinner />
            <span className="text-sm">Recherche du produit {state.code}…</span>
          </Card>
        )}

        {p && draft && m && (
          <>
            <Card>
              <div className="flex gap-3">
                {p.imageUrl && <img src={p.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl bg-white object-contain" />}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{p.name}</div>
                  {p.brand && <div className="text-sm text-muted">{p.brand}</div>}
                  <div className="num mt-1 text-xs text-faint">
                    Pour 100 {p.unit} : {fmtInt(p.kcal100)} kcal · P {fmtG(p.p100)} · G {fmtG(p.c100)} · L {fmtG(p.f100)}
                    {state.k === 'found' && state.fromCache ? ' · (cache)' : ''}
                  </div>
                </div>
              </div>
            </Card>
            <NumberField
              label={`Quantité consommée (${draft.unit})`}
              value={draft.qty}
              suffix={draft.unit}
              decimals={0}
              onChange={(v) => setDraft({ ...draft, qty: v ?? 0 })}
            />
            {fractions.length > 0 && (
              <div className="no-scrollbar flex gap-2 overflow-x-auto">
                {fractions.map((f) => (
                  <Chip key={f.l} active={draft.qty === f.q} onClick={() => setDraft({ ...draft, qty: f.q })}>
                    {f.l}
                  </Chip>
                ))}
              </div>
            )}
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {quick.map((q) => (
                <Chip key={q} active={draft.qty === q} onClick={() => setDraft({ ...draft, qty: q })}>
                  {q === p.servingQty ? `1 portion (${fmtInt(q)} ${draft.unit})` : `${q} ${draft.unit}`}
                </Chip>
              ))}
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-surface-2 px-4 py-3">
              <span className="num text-lg font-bold text-kcal">{fmtInt(m.kcal)} kcal</span>
              <MacroLine m={m} className="text-sm" />
            </div>
          </>
        )}

        {state.k === 'missing' && (
          <Card className="border-off/30">
            <p className="text-sm text-off">{state.reason}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button size="sm" icon={<Tag className="h-4 w-4" />} onClick={() => replaceTop({ name: 'addLabel', target })}>
                Photo étiquette
              </Button>
              <Button size="sm" icon={<Keyboard className="h-4 w-4" />} onClick={() => replaceTop({ name: 'addManual', target })}>
                Saisie manuelle
              </Button>
            </div>
          </Card>
        )}

        {state.k !== 'scanning' && state.k !== 'loading' && (
          <div className="space-y-3 pt-2">
            {canScan && (
              <Button variant={p ? 'secondary' : 'accent'} size="lg" full icon={<ScanBarcode className="h-5 w-5" />} onClick={scan}>
                {p ? 'Scanner un autre produit' : 'Scanner un code-barres'}
              </Button>
            )}
            <TextField
              label="Ou saisir le code à la main"
              value={manualCode}
              onChange={(v) => setManualCode(v.replace(/[^\d]/g, ''))}
              placeholder="3017620422003"
              type="tel"
              right={
                <button
                  aria-label="Rechercher"
                  className="press grid h-9 w-9 place-items-center rounded-full bg-surface-3"
                  onClick={() => lookup(manualCode)}
                >
                  <Search className="h-4 w-4" />
                </button>
              }
            />
          </div>
        )}
      </div>
      <WebScanner open={webScan} onResult={onWebResult} onClose={() => setWebScan(false)} />
      {draft && <FavoriteSheet open={fav} drafts={[draft]} defaultName={draft.name} onClose={() => setFav(false)} />}
    </Screen>
  );
}
