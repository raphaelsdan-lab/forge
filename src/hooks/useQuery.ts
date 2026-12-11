import { useEffect, useRef, useState } from 'react';
import { useApp } from '../store/app';

/**
 * Charge des données asynchrones et les recharge automatiquement
 * à chaque écriture en base (store.version) ou changement de dépendances.
 * Garde l'ancienne valeur pendant le rechargement : aucun clignotement.
 */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[]): { data: T | undefined; loading: boolean; error: unknown } {
  const version = useApp((s) => s.version);
  const [state, setState] = useState<{ data: T | undefined; loading: boolean; error: unknown }>({
    data: undefined,
    loading: true,
    error: null,
  });
  const seq = useRef(0);

  useEffect(() => {
    const my = ++seq.current;
    setState((s) => ({ ...s, loading: true }));
    fn().then(
      (data) => {
        if (my === seq.current) setState({ data, loading: false, error: null });
      },
      (error: unknown) => {
        if (my === seq.current) setState((s) => ({ data: s.data, loading: false, error }));
        console.error(error);
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, ...deps]);

  return state;
}
