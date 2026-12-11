import { useEffect, useRef } from 'react';

/**
 * Pile globale de gestionnaires du bouton « retour » Android.
 * Le dernier gestionnaire monté (feuille, dialogue, écran) est appelé en premier.
 */
type Handler = () => void;
const handlers: { id: number; fn: () => void }[] = [];
let seq = 0;

export function handleBackPress(): boolean {
  const top = handlers[handlers.length - 1];
  if (!top) return false;
  top.fn();
  return true;
}

export function useBackHandler(active: boolean, fn: Handler) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return;
    const id = ++seq;
    handlers.push({ id, fn: () => ref.current() });
    return () => {
      const i = handlers.findIndex((h) => h.id === id);
      if (i >= 0) handlers.splice(i, 1);
    };
  }, [active]);
}
