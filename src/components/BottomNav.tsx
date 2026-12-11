import { BarChart3, CalendarDays, Dumbbell, HeartPulse, Home, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp, type Tab } from '../store/app';
import { haptic } from '../lib/haptics';
import { defaultMealForNow } from '../lib/nutrition';
import { cx } from './ui';

export function BottomNav() {
  const tab = useApp((s) => s.tab);
  const setTab = useApp((s) => s.setTab);
  const openAdd = useApp((s) => s.openAdd);
  const journalDate = useApp((s) => s.journalDate);
  const today = useApp((s) => s.today);
  const focus = useApp((s) => s.settings.trainingFocus);

  const item = (t: Tab, label: string, icon: ReactNode) => (
    <button
      onClick={() => {
        haptic.select();
        if (tab === t) document.querySelector('[data-tab-scroll]')?.scrollTo({ top: 0, behavior: 'smooth' });
        setTab(t);
      }}
      className={cx('press flex flex-1 flex-col items-center justify-center gap-1 pt-1', tab === t ? 'text-ink' : 'text-faint')}
      aria-current={tab === t ? 'page' : undefined}
    >
      <span className={cx('grid h-8 w-14 place-items-center rounded-full transition-colors', tab === t && 'bg-kcal/15 text-kcal')}>{icon}</span>
      <span className="text-[10px] font-semibold">{label}</span>
    </button>
  );

  return (
    <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 backdrop-blur">
      <div className="flex items-stretch px-2" style={{ height: 'var(--nav-h)' }}>
        {item('home', 'Accueil', <Home className="h-[22px] w-[22px]" />)}
        {item('journal', 'Journal', <CalendarDays className="h-[22px] w-[22px]" />)}
        <div className="flex flex-1 items-center justify-center">
          <button
            aria-label="Ajouter un aliment"
            onClick={() => {
              haptic.medium();
              // Depuis le journal : ajoute au jour sélectionné (rattrapage / planification)
              const date = tab === 'journal' ? journalDate : today;
              openAdd({ date, meal: defaultMealForNow() });
            }}
            className="press grid h-14 w-14 place-items-center rounded-2xl bg-kcal text-black shadow-lg shadow-kcal/20"
          >
            <Plus className="h-7 w-7" strokeWidth={2.6} />
          </button>
        </div>
        {item(
          'training',
          focus === 'cardio' ? 'Cardio' : focus === 'mixed' ? 'Sport' : 'Muscu',
          focus === 'strength' ? <Dumbbell className="h-[22px] w-[22px]" /> : <HeartPulse className="h-[22px] w-[22px]" />,
        )}
        {item('track', 'Suivi', <BarChart3 className="h-[22px] w-[22px]" />)}
      </div>
    </nav>
  );
}
