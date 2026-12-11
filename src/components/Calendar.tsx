import { useMemo, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { daysInMonth, formatMonth, startOfMonthKey, toKey, todayKey } from '../lib/dates';
import { haptic } from '../lib/haptics';
import { cx, IconButton } from './ui';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

export interface CalendarProps {
  year: number;
  month: number; // 0..11
  selected?: string;
  onSelect: (key: string) => void;
  onMonthChange: (year: number, month: number) => void;
  renderDot?: (key: string) => ReactNode;
  dayClassName?: (key: string) => string | undefined;
}

export function Calendar({ year, month, selected, onSelect, onMonthChange, renderDot, dayClassName }: CalendarProps) {
  const today = todayKey();
  const cells = useMemo(() => {
    const first = new Date(year, month, 1);
    const offset = (first.getDay() + 6) % 7; // lundi = 0
    const n = daysInMonth(year, month);
    const out: (string | null)[] = Array.from({ length: offset }, () => null);
    for (let d = 1; d <= n; d++) out.push(toKey(new Date(year, month, d)));
    while (out.length % 7) out.push(null);
    return out;
  }, [year, month]);

  const shift = (delta: number) => {
    haptic.select();
    const d = new Date(year, month + delta, 1);
    onMonthChange(d.getFullYear(), d.getMonth());
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <IconButton label="Mois précédent" onClick={() => shift(-1)}>
          <ChevronLeft className="h-5 w-5" />
        </IconButton>
        <button
          className="press text-[15px] font-semibold"
          onClick={() => {
            const t = new Date();
            onMonthChange(t.getFullYear(), t.getMonth());
            onSelect(todayKey());
          }}
        >
          {formatMonth(year, month)}
        </button>
        <IconButton label="Mois suivant" onClick={() => shift(1)}>
          <ChevronRight className="h-5 w-5" />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w, i) => (
          <div key={i} className="pb-1 text-[11px] font-semibold text-faint">
            {w}
          </div>
        ))}
        {cells.map((k, i) =>
          k ? (
            <button
              key={k}
              onClick={() => {
                haptic.select();
                onSelect(k);
              }}
              className={cx(
                'press relative flex aspect-square flex-col items-center justify-center rounded-2xl text-[15px] font-medium',
                k === selected ? 'bg-ink text-black' : k === today ? 'bg-surface-3 text-ink' : 'text-ink',
                k > today && k !== selected && 'text-muted',
                dayClassName?.(k),
              )}
            >
              <span className="num">{Number(k.slice(8))}</span>
              <span className="absolute bottom-1.5 h-1.5">{renderDot?.(k)}</span>
            </button>
          ) : (
            <div key={`e${i}`} />
          ),
        )}
      </div>
    </div>
  );
}

export function monthStart(year: number, month: number) {
  return startOfMonthKey(year, month);
}
