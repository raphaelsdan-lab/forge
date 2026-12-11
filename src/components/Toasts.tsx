import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';
import { useApp } from '../store/app';
import { cx } from './ui';

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div
      className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4"
      style={{ bottom: 'calc(var(--nav-h) + var(--sab) + 16px)' }}
    >
      {toasts.map((t) => {
        const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'warning' ? AlertTriangle : t.tone === 'error' ? XCircle : Info;
        const color =
          t.tone === 'success' ? 'text-ok' : t.tone === 'warning' ? 'text-off' : t.tone === 'error' ? 'text-danger' : 'text-muted';
        return (
          <div
            key={t.id}
            className="pointer-events-auto flex w-full max-w-md animate-pop items-center gap-3 rounded-2xl border border-line-strong bg-surface-2/95 px-4 py-3 shadow-2xl shadow-black backdrop-blur"
          >
            <Icon className={cx('h-5 w-5 shrink-0', color)} />
            <span className="min-w-0 flex-1 text-sm">{t.text}</span>
            {t.action && (
              <button
                className="press shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-kcal"
                onClick={() => {
                  t.action?.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
