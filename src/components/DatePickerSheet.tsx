import { useEffect, useState } from 'react';
import { Sheet } from './Sheet';
import { Calendar } from './Calendar';
import { Button, Chip } from './ui';
import { addDays, fromKey, relativeDayLabel, todayKey } from '../lib/dates';

export function DatePickerSheet({
  open,
  title,
  initial,
  confirmLabel,
  onClose,
  onPick,
}: {
  open: boolean;
  title: string;
  initial?: string;
  confirmLabel: (label: string) => string;
  onClose: () => void;
  onPick: (date: string) => void;
}) {
  const start = fromKey(initial ?? todayKey());
  const [ym, setYm] = useState({ y: start.getFullYear(), m: start.getMonth() });
  const [sel, setSel] = useState(initial ?? todayKey());
  const today = todayKey();
  useEffect(() => {
    if (!open) return;
    const d = fromKey(initial ?? todayKey());
    setYm({ y: d.getFullYear(), m: d.getMonth() });
    setSel(initial ?? todayKey());
  }, [open, initial]);
  const quick = [
    { k: addDays(today, -1), l: 'Hier' },
    { k: today, l: "Aujourd'hui" },
    { k: addDays(today, 1), l: 'Demain' },
  ];
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <Button variant="primary" full onClick={() => onPick(sel)}>
          {confirmLabel(relativeDayLabel(sel))}
        </Button>
      }
    >
      <div className="no-scrollbar mb-3 flex gap-2 overflow-x-auto">
        {quick.map((q) => (
          <Chip
            key={q.k}
            active={sel === q.k}
            onClick={() => {
              setSel(q.k);
              const d = fromKey(q.k);
              setYm({ y: d.getFullYear(), m: d.getMonth() });
            }}
          >
            {q.l}
          </Chip>
        ))}
      </div>
      <Calendar
        year={ym.y}
        month={ym.m}
        selected={sel}
        onSelect={setSel}
        onMonthChange={(y, m) => setYm({ y, m })}
      />
    </Sheet>
  );
}
