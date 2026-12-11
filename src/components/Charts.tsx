import { useState } from 'react';
import { fmtInt, fmt1 } from '../lib/format';

/**
 * Graphiques SVG légers (aucune librairie) : rendu instantané, net sur tous les écrans.
 * Toucher une barre / un point affiche sa valeur.
 */

export function BarChart({
  data,
  goal,
  color,
  height = 150,
  unit = '',
  overColor = 'var(--color-off)',
  goalMode = 'max',
}: {
  data: { label: string; value: number | null }[];
  goal?: number;
  color: string;
  height?: number;
  unit?: string;
  overColor?: string;
  /** 'max' : dépasser l'objectif est un écart ; 'min' : il faut l'atteindre. */
  goalMode?: 'max' | 'min';
}) {
  const [active, setActive] = useState<number | null>(null);
  const W = 320;
  const H = height;
  const padB = 18;
  const padT = 16;
  const values = data.map((d) => d.value ?? 0);
  const maxV = Math.max(1, goal ?? 0, ...values) * 1.08;
  const bw = W / Math.max(1, data.length);
  const y = (v: number) => padT + (H - padB - padT) * (1 - v / maxV);
  const labelEvery = Math.ceil(data.length / 7);

  return (
    <div>
      <div className="mb-1 h-5 text-xs text-muted">
        {active != null && data[active] ? (
          <span>
            <span className="text-ink">{data[active].label}</span> ·{' '}
            <span className="num font-semibold text-ink">
              {data[active].value == null ? '—' : `${fmtInt(data[active].value!)}${unit}`}
            </span>
          </span>
        ) : goal ? (
          <span>
            Objectif <span className="num">{fmtInt(goal)}{unit}</span>
          </span>
        ) : null}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} onMouseLeave={() => setActive(null)}>
        {data.map((d, i) => {
          const v = d.value;
          const x = i * bw + bw * 0.18;
          const w = bw * 0.64;
          const off = goal != null && v != null && (goalMode === 'max' ? v > goal * 1.05 : v < goal * 0.95);
          return (
            <g key={i} onClick={() => setActive(i)} onTouchStart={() => setActive(i)}>
              <rect x={i * bw} y={0} width={bw} height={H} fill="transparent" />
              {v != null && v > 0 && (
                <rect
                  x={x}
                  y={y(v)}
                  width={w}
                  height={Math.max(2, H - padB - y(v))}
                  rx={Math.min(4, w / 2)}
                  fill={off ? overColor : color}
                  opacity={active == null || active === i ? 1 : 0.45}
                />
              )}
              {i % labelEvery === 0 && (
                <text
                  x={i === 0 ? i * bw + 2 : i * bw + bw / 2}
                  y={H - 4}
                  textAnchor={i === 0 ? 'start' : 'middle'}
                  fontSize="10"
                  fill="var(--color-faint)"
                >
                  {d.label}
                </text>
              )}
            </g>
          );
        })}
        {goal != null && (
          <line
            x1={0}
            x2={W}
            y1={y(goal)}
            y2={y(goal)}
            stroke="var(--color-ink)"
            strokeOpacity={0.5}
            strokeDasharray="4 4"
            strokeWidth={1}
          />
        )}
      </svg>
    </div>
  );
}

export interface LineSeries {
  name: string;
  color: string;
  values: (number | null)[];
  unit?: string;
  decimals?: 0 | 1;
}

export function LineChart({
  labels,
  series,
  height = 160,
  refLine,
  minY,
}: {
  labels: string[];
  series: LineSeries[];
  height?: number;
  refLine?: number;
  minY?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const W = 320;
  const H = height;
  const padB = 18;
  const padT = 12;
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  if (refLine != null) all.push(refLine);
  if (!all.length) return <div className="grid h-24 place-items-center text-sm text-faint">Pas encore de données</div>;
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (minY != null) lo = Math.min(lo, minY);
  if (hi - lo < 1e-6) {
    hi += 1;
    lo -= 1;
  }
  const pad = (hi - lo) * 0.12;
  lo -= pad;
  hi += pad;
  const n = labels.length;
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * (W - 12) + 6);
  const y = (v: number) => padT + (H - padB - padT) * (1 - (v - lo) / (hi - lo));
  const labelEvery = Math.ceil(n / 6);

  const path = (vals: (number | null)[]) => {
    let d = '';
    let pen = false;
    vals.forEach((v, i) => {
      if (v == null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  };

  return (
    <div>
      <div className="mb-1 flex min-h-5 flex-wrap gap-x-3 text-xs text-muted">
        {active != null ? (
          <>
            <span className="text-ink">{labels[active]}</span>
            {series.map((s) => (
              <span key={s.name} style={{ color: s.color }} className="num">
                {s.name} {s.values[active] == null ? '—' : `${s.decimals === 1 ? fmt1(s.values[active]!) : fmtInt(s.values[active]!)}${s.unit ?? ''}`}
              </span>
            ))}
          </>
        ) : (
          series.map((s) => (
            <span key={s.name} className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
              {s.name}
            </span>
          ))
        )}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none"
        style={{ height }}
        onPointerMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const rel = ((e.clientX - r.left) / r.width) * W;
          const i = Math.round(((rel - 6) / (W - 12)) * (n - 1));
          setActive(Math.max(0, Math.min(n - 1, i)));
        }}
        onPointerLeave={() => setActive(null)}
      >
        {refLine != null && (
          <line x1={0} x2={W} y1={y(refLine)} y2={y(refLine)} stroke="var(--color-ink)" strokeOpacity={0.35} strokeDasharray="4 4" />
        )}
        {series.map((s) => (
          <g key={s.name}>
            <path d={path(s.values)} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
            {s.values.map((v, i) =>
              v == null ? null : (
                <circle key={i} cx={x(i)} cy={y(v)} r={active === i ? 4.5 : n > 20 ? 0 : 2.5} fill={s.color} />
              ),
            )}
          </g>
        ))}
        {active != null && <line x1={x(active)} x2={x(active)} y1={padT} y2={H - padB} stroke="var(--color-line-strong)" />}
        {labels.map((l, i) =>
          i % labelEvery === 0 ? (
            <text
              key={i}
              x={x(i)}
              y={H - 4}
              textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}
              fontSize="10"
              fill="var(--color-faint)"
            >
              {l}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}
