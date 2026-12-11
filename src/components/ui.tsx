import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { ChevronLeft, Loader2 } from 'lucide-react';
import { haptic } from '../lib/haptics';
import { parseNum } from '../lib/format';
import { useApp } from '../store/app';

/** Vrai à partir de la 2e image : permet d'animer jauges et anneaux depuis zéro à l'apparition. */
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setM(true));
    return () => cancelAnimationFrame(r);
  }, []);
  return m;
}

/** Nombre animé (compteur qui défile jusqu'à la valeur). */
export function useCountUp(value: number, ms = 700) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      setShown(value);
      from.current = value;
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const v = a + (value - a) * e;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      from.current = value;
    };
  }, [value, ms]);
  return shown;
}

const cx = (...c: unknown[]) => c.filter((x): x is string => typeof x === 'string' && x.length > 0).join(' ');
export { cx };

// ─── Bouton ─────────────────────────────────────────────────────────────────

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';

export function Button({
  variant = 'secondary',
  size = 'md',
  full,
  loading,
  icon,
  children,
  className,
  onClick,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm' | 'md' | 'lg';
  full?: boolean;
  loading?: boolean;
  icon?: ReactNode;
}) {
  const v: Record<Variant, string> = {
    primary: 'bg-ink text-black',
    accent: 'bg-kcal text-black',
    secondary: 'bg-surface-2 text-ink border border-line',
    ghost: 'bg-transparent text-ink',
    danger: 'bg-danger/15 text-danger border border-danger/25',
  };
  const s = { sm: 'h-9 px-3 text-sm rounded-xl', md: 'h-12 px-4 text-[15px] rounded-2xl', lg: 'h-14 px-5 text-base rounded-2xl' };
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      onClick={(e) => {
        haptic.tap();
        onClick?.(e);
      }}
      className={cx(
        'press inline-flex items-center justify-center gap-2 font-semibold select-none disabled:opacity-40',
        v[variant],
        s[size],
        full && 'w-full',
        className,
      )}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function IconButton({
  label,
  children,
  className,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      {...rest}
      onClick={(e) => {
        haptic.tap();
        onClick?.(e);
      }}
      className={cx('press grid h-11 w-11 place-items-center rounded-full text-ink active:bg-surface-2', className)}
    >
      {children}
    </button>
  );
}

// ─── Conteneurs ─────────────────────────────────────────────────────────────

/** Palette d'accents : chaque type de bloc a sa couleur, pour une lecture plus rapide et moins monotone. */
export const ACCENT = {
  mint: 'var(--color-kcal)',
  violet: 'var(--color-protein)',
  amber: 'var(--color-amber)',
  pink: 'var(--color-fat)',
  sky: 'var(--color-sky)',
  indigo: 'var(--color-indigo)',
  coral: 'var(--color-coral)',
  teal: 'var(--color-teal)',
} as const;

/** Fond teinté d'une couleur d'accent (dégradé doux + bordure légèrement colorée). */
export function tintStyle(color: string, strength = 14) {
  return {
    backgroundImage: `linear-gradient(180deg, rgb(255 255 255 / 0.04), rgb(255 255 255 / 0) 42%), radial-gradient(130% 110% at 0% 0%, color-mix(in srgb, ${color} ${strength}%, transparent), transparent 62%)`,
    borderColor: `color-mix(in srgb, ${color} 24%, transparent)`,
  };
}

/** Pastille d'icône colorée. */
export function IconBadge({ color, children, size = 36 }: { color: string; children: ReactNode; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-xl"
      style={{ width: size, height: size, color, background: `color-mix(in srgb, ${color} 16%, transparent)` }}
    >
      {children}
    </span>
  );
}

export function Card({
  children,
  className,
  onClick,
  tint,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  tint?: string;
}) {
  return (
    <div
      onClick={onClick}
      style={tint ? tintStyle(tint) : undefined}
      className={cx('sheen rounded-3xl border border-line bg-surface p-4', onClick && 'press active:bg-surface-2', className)}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-2 mt-6 flex items-center justify-between px-1">
      <h2 className="text-[13px] font-semibold uppercase tracking-wider text-muted">{children}</h2>
      {right}
    </div>
  );
}

export function Empty({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      {icon && <div className="mb-1 text-faint">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {text && <p className="text-sm text-muted">{text}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

// ─── Écran plein (route) ────────────────────────────────────────────────────

export function Screen({
  title,
  subtitle,
  right,
  children,
  footer,
  onBack,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onBack?: () => void;
}) {
  const pop = useApp((s) => s.pop);
  return (
    <div className="fixed inset-0 z-30 flex animate-slide-in flex-col bg-bg">
      <header className="pt-safe shrink-0 border-b border-line bg-bg/95 backdrop-blur">
        <div className="flex h-14 items-center gap-1 px-2">
          <IconButton label="Retour" onClick={onBack ?? pop}>
            <ChevronLeft className="h-6 w-6" />
          </IconButton>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[17px] font-semibold">{title}</h1>
            {subtitle && <div className="truncate text-xs text-muted">{subtitle}</div>}
          </div>
          {right}
        </div>
      </header>
      <main className="scroll-y flex-1 px-4 pb-8">{children}</main>
      {footer && <div className="pb-safe shrink-0 border-t border-line bg-bg px-4 pt-3 pb-3">{footer}</div>}
    </div>
  );
}

// ─── Champs ─────────────────────────────────────────────────────────────────

export function Label({ children }: { children: ReactNode }) {
  return <span className="mb-1.5 block text-xs font-medium text-muted">{children}</span>;
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  multiline,
  autoFocus,
  type = 'text',
  right,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  autoFocus?: boolean;
  type?: string;
  right?: ReactNode;
}) {
  const cls =
    'w-full rounded-2xl border border-line bg-surface-2 px-4 py-3 text-[15px] outline-none placeholder:text-faint focus:border-line-strong';
  return (
    <label className="block">
      {label && <Label>{label}</Label>}
      <div className="relative">
        {multiline ? (
          <textarea
            className={cx(cls, 'min-h-24 resize-none', right && 'pr-14')}
            value={value}
            placeholder={placeholder}
            autoFocus={autoFocus}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : (
          <input
            className={cx(cls, 'h-12', right && 'pr-14')}
            type={type}
            value={value}
            placeholder={placeholder}
            autoFocus={autoFocus}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
        {right && <div className="absolute right-1.5 top-1.5">{right}</div>}
      </div>
    </label>
  );
}

/**
 * Champ numérique tolérant (virgule ou point), clavier décimal natif.
 * Garde la saisie brute pendant la frappe pour permettre « 1, » → « 1,5 ».
 */
export function NumberField({
  label,
  value,
  onChange,
  suffix,
  placeholder,
  decimals = 1,
  integer,
  min,
  max,
  className,
  compact,
  selectOnFocus = true,
}: {
  label?: string;
  value: number | null;
  onChange: (v: number | null) => void;
  suffix?: string;
  placeholder?: string;
  decimals?: number;
  integer?: boolean;
  min?: number;
  max?: number;
  className?: string;
  compact?: boolean;
  selectOnFocus?: boolean;
}) {
  const toText = (v: number | null) =>
    v == null ? '' : integer ? String(Math.round(v)) : String(Math.round(v * 10 ** decimals) / 10 ** decimals).replace('.', ',');
  const [text, setText] = useState(toText(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(toText(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, focused]);

  return (
    <label className={cx('block', className)}>
      {label && <Label>{label}</Label>}
      <div
        className={cx(
          'flex items-center rounded-2xl border border-line bg-surface-2 focus-within:border-line-strong',
          compact ? 'h-11 px-3' : 'h-12 px-4',
        )}
      >
        <input
          className="num w-full min-w-0 bg-transparent text-[16px] font-semibold outline-none placeholder:font-normal placeholder:text-faint"
          inputMode={integer ? 'numeric' : 'decimal'}
          value={text}
          placeholder={placeholder}
          onFocus={(e) => {
            setFocused(true);
            if (selectOnFocus) setTimeout(() => e.target.select(), 0);
          }}
          onBlur={() => {
            setFocused(false);
            setText(toText(value));
          }}
          onChange={(e) => {
            const raw = e.target.value;
            setText(raw);
            let n = parseNum(raw);
            if (n != null) {
              if (integer) n = Math.round(n);
              if (min != null) n = Math.max(min, n);
              if (max != null) n = Math.min(max, n);
            }
            onChange(n);
          }}
        />
        {suffix && <span className="ml-2 shrink-0 text-sm text-muted">{suffix}</span>}
      </div>
    </label>
  );
}

// ─── Sélecteurs ─────────────────────────────────────────────────────────────

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div className={cx('flex rounded-2xl border border-line bg-surface p-1', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => {
            haptic.select();
            onChange(o.value);
          }}
          className={cx(
            'press h-10 flex-1 rounded-xl text-sm font-semibold transition-colors',
            value === o.value ? 'bg-surface-3 text-ink' : 'text-muted',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Chip({
  active,
  children,
  onClick,
  color,
}: {
  active?: boolean;
  children: ReactNode;
  onClick?: () => void;
  color?: string;
}) {
  return (
    <button
      onClick={() => {
        haptic.select();
        onClick?.();
      }}
      style={active && color ? { borderColor: color, color } : undefined}
      className={cx(
        'press h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap',
        active ? 'border-ink bg-surface-3 text-ink' : 'border-line bg-surface text-muted',
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode }) {
  return (
    <button
      onClick={() => {
        haptic.select();
        onChange(!checked);
      }}
      className="press flex w-full items-center gap-3 py-3 text-left"
    >
      <div className="min-w-0 flex-1">
        <div className="text-[15px]">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
      </div>
      <span
        className={cx(
          'relative h-7 w-12 shrink-0 rounded-full transition-colors',
          checked ? 'bg-kcal' : 'bg-surface-3',
        )}
      >
        <span
          className={cx(
            'absolute top-1 h-5 w-5 rounded-full bg-white transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </span>
    </button>
  );
}

// ─── Indicateurs ────────────────────────────────────────────────────────────

export function ProgressBar({ value, max, color, height = 8 }: { value: number; max: number; color: string; height?: number }) {
  const mounted = useMounted();
  const pct = mounted && max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const over = max > 0 && value > max;
  return (
    <div className="w-full overflow-hidden rounded-full bg-surface-3" style={{ height }}>
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${pct}%`, background: over ? 'var(--color-off)' : color }}
      />
    </div>
  );
}

export function Ring({
  value,
  max,
  size = 180,
  stroke = 14,
  color,
  children,
}: {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  color: string;
  children?: ReactNode;
}) {
  const mounted = useMounted();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = mounted && max > 0 ? value / max : 0;
  const main = Math.min(1, ratio);
  const over = Math.min(1, Math.max(0, ratio - 1));
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-surface-3)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - main)}
          style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22,1,0.36,1)' }}
        />
        {over > 0 && (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="var(--color-off)"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - over)}
            style={{ transition: 'stroke-dashoffset 700ms cubic-bezier(0.22,1,0.36,1)' }}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('animate-spin', className ?? 'h-5 w-5')} />;
}

/** Double anneau (calories à l'extérieur, protéines à l'intérieur) — reprend le logo de l'app. */
export function DualRing({
  outer,
  inner,
  size = 168,
  children,
}: {
  outer: { value: number; max: number; color: string };
  inner: { value: number; max: number; color: string };
  size?: number;
  children?: ReactNode;
}) {
  const s1 = size * 0.085;
  const s2 = size * 0.06;
  const r1 = (size - s1) / 2;
  const r2 = r1 - s1 / 2 - size * 0.035 - s2 / 2;
  const arc = (r: number, ratio: number) => {
    const c = 2 * Math.PI * r;
    return { strokeDasharray: c, strokeDashoffset: c * (1 - Math.max(0, Math.min(1, ratio))) };
  };
  const mounted = useMounted();
  const o = mounted && outer.max > 0 ? outer.value / outer.max : 0;
  const i = mounted && inner.max > 0 ? inner.value / inner.max : 0;
  const tr = { transition: 'stroke-dashoffset 1100ms cubic-bezier(0.22,1,0.36,1)' };
  const c = size / 2;
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={c} cy={c} r={r1} fill="none" stroke="var(--color-surface-3)" strokeWidth={s1} />
        <circle cx={c} cy={c} r={r1} fill="none" stroke={outer.color} strokeWidth={s1} strokeLinecap="round" style={{ ...arc(r1, o), ...tr }} />
        {o > 1 && (
          <circle cx={c} cy={c} r={r1} fill="none" stroke="var(--color-off)" strokeWidth={s1} strokeLinecap="round" style={{ ...arc(r1, o - 1), ...tr }} />
        )}
        <circle cx={c} cy={c} r={r2} fill="none" stroke="var(--color-surface-3)" strokeWidth={s2} />
        <circle cx={c} cy={c} r={r2} fill="none" stroke={inner.color} strokeWidth={s2} strokeLinecap="round" style={{ ...arc(r2, i), ...tr }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}
