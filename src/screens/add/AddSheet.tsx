import { Camera, PenLine, ScanBarcode, Star, Tag, Keyboard } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp, type Route } from '../../store/app';
import { Sheet } from '../../components/Sheet';
import { MEAL_LABEL } from '../../lib/nutrition';
import { relativeDayLabel } from '../../lib/dates';
import { haptic } from '../../lib/haptics';
import { cx } from '../../components/ui';

/** Hub d'ajout (bouton + central) : toutes les méthodes de saisie en 1 tap. */
export function AddSheet() {
  const target = useApp((s) => s.addSheet);
  const openAdd = useApp((s) => s.openAdd);
  const push = useApp((s) => s.push);
  const go = (name: Extract<Route, { target: unknown }>['name']) => {
    if (!target) return;
    haptic.tap();
    push({ name, target } as Route);
  };

  return (
    <Sheet
      open={!!target}
      onClose={() => openAdd(null)}
      title={target ? `Ajouter · ${MEAL_LABEL[target.meal]}` : ''}
    >
      {target && (
        <>
          <p className="-mt-1 mb-4 text-sm text-muted">{relativeDayLabel(target.date)} — modifiable à l'étape suivante</p>
          <button
            onClick={() => go('addPhoto')}
            className="press mb-3 flex w-full items-center gap-4 rounded-3xl bg-kcal p-5 text-left text-black"
          >
            <Camera className="h-8 w-8" />
            <div>
              <div className="text-lg font-bold">Photo de l'assiette</div>
              <div className="text-sm opacity-75">Analyse IA calibrée sur ton assiette</div>
            </div>
          </button>
          <div className="grid grid-cols-2 gap-3 pb-2">
            <Tile icon={<ScanBarcode className="h-6 w-6" />} title="Code-barres" sub="Open Food Facts" onClick={() => go('addBarcode')} />
            <Tile icon={<Tag className="h-6 w-6" />} title="Étiquette" sub="Photo du tableau" onClick={() => go('addLabel')} />
            <Tile icon={<PenLine className="h-6 w-6" />} title="Texte ou voix" sub="Écris ou dicte ton repas" onClick={() => go('addText')} />
            <Tile icon={<Star className="h-6 w-6" />} title="Favoris & récents" sub="Ajout en 1 tap" onClick={() => go('addFavorites')} accent />
            <Tile icon={<Keyboard className="h-6 w-6" />} title="Saisie manuelle" sub="Valeurs connues" onClick={() => go('addManual')} wide />
          </div>
        </>
      )}
    </Sheet>
  );
}

function Tile({
  icon,
  title,
  sub,
  onClick,
  accent,
  wide,
}: {
  icon: ReactNode;
  title: string;
  sub: string;
  onClick: () => void;
  accent?: boolean;
  wide?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'press flex items-center gap-3 rounded-3xl border border-line bg-surface-2 p-4 text-left',
        wide && 'col-span-2',
      )}
    >
      <span className={cx('shrink-0', accent ? 'text-carbs' : 'text-ink')}>{icon}</span>
      <div className="min-w-0">
        <div className="leading-tight font-semibold">{title}</div>
        <div className="mt-0.5 text-xs leading-snug text-muted">{sub}</div>
      </div>
    </button>
  );
}
