import { create } from 'zustand';
import { Sheet } from './Sheet';
import { Button } from './ui';
import { haptic } from '../lib/haptics';

interface ConfirmReq {
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
  resolve: (v: boolean) => void;
}

const useConfirmStore = create<{ req: ConfirmReq | null; set: (r: ConfirmReq | null) => void }>((set) => ({
  req: null,
  set: (req) => set({ req }),
}));

/** Demande de confirmation (promesse) — toujours nommer l'action dans le bouton. */
export function confirmAction(opts: { title: string; message?: string; confirmLabel: string; danger?: boolean }) {
  if (opts.danger) haptic.warning();
  return new Promise<boolean>((resolve) => useConfirmStore.getState().set({ ...opts, resolve }));
}

export function ConfirmHost() {
  const { req, set } = useConfirmStore();
  const close = (v: boolean) => {
    req?.resolve(v);
    set(null);
  };
  return (
    <Sheet open={!!req} onClose={() => close(false)} title={req?.title}>
      {req?.message && <p className="mb-5 text-[15px] leading-relaxed text-muted">{req.message}</p>}
      <div className="flex gap-3 pb-1">
        <Button full onClick={() => close(false)}>
          Annuler
        </Button>
        <Button full variant={req?.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
          {req?.confirmLabel}
        </Button>
      </div>
    </Sheet>
  );
}
