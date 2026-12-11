import { useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useBackHandler } from '../hooks/useBack';
import { cx, IconButton } from './ui';

/**
 * Feuille modale par le bas (bottom sheet), pensée pour le pouce :
 * - glisser la poignée vers le bas ou toucher le fond pour fermer ;
 * - le bouton retour Android ferme la feuille.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  tall,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  tall?: boolean;
}) {
  useBackHandler(open, onClose);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);

  if (!open) return null;

  const onStart = (y: number) => {
    start.current = y;
  };
  const onMove = (y: number) => {
    if (start.current == null) return;
    setDrag(Math.max(0, y - start.current));
  };
  const onEnd = () => {
    if (drag > 110) onClose();
    setDrag(0);
    start.current = null;
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 animate-fade-in bg-black/70" onClick={onClose} />
      <div
        className={cx(
          'relative flex animate-sheet-up flex-col rounded-t-[28px] border-t border-line bg-surface',
          tall ? 'h-[92vh]' : 'max-h-[90vh]',
        )}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: drag ? 'none' : 'transform 200ms' }}
      >
        <div
          className="shrink-0 touch-none px-4 pt-2"
          onTouchStart={(e) => onStart(e.touches[0].clientY)}
          onTouchMove={(e) => onMove(e.touches[0].clientY)}
          onTouchEnd={onEnd}
        >
          <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-surface-3" />
          {title && (
            <div className="flex items-center gap-2 pb-2">
              <h3 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h3>
              <IconButton label="Fermer" onClick={onClose} className="-mr-2">
                <X className="h-5 w-5 text-muted" />
              </IconButton>
            </div>
          )}
        </div>
        <div className="scroll-y min-h-0 flex-1 px-4 pb-4">{children}</div>
        {footer && <div className="pb-safe shrink-0 border-t border-line px-4 pt-3 pb-3">{footer}</div>}
        {!footer && <div className="pb-safe shrink-0" />}
      </div>
    </div>,
    document.body,
  );
}
