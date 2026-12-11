import { useEffect } from 'react';
import { useApp, type Route } from './store/app';
import { BottomNav } from './components/BottomNav';
import { Toasts } from './components/Toasts';
import { ConfirmHost } from './components/Confirm';
import { RestTimerHost } from './components/RestTimer';
import { CelebrateHost } from './components/Celebrate';
import { Home } from './screens/Home';
import { Journal } from './screens/Journal';
import { TrainingHome } from './screens/training/TrainingHome';
import { TrackHome } from './screens/track/TrackHome';
import { AddSheet } from './screens/add/AddSheet';
import { AddPhoto } from './screens/add/AddPhoto';
import { AddBarcode } from './screens/add/AddBarcode';
import { AddLabel } from './screens/add/AddLabel';
import { AddText } from './screens/add/AddText';
import { AddManual } from './screens/add/AddManual';
import { AddFavorites } from './screens/add/AddFavorites';
import { SettingsScreen } from './screens/settings/Settings';
import { Containers } from './screens/settings/Containers';
import { WorkoutScreen } from './screens/training/WorkoutScreen';
import { ExerciseLibrary, ExercisePicker } from './screens/training/ExerciseList';
import { TemplateEdit } from './screens/training/TemplateEdit';
import { ExerciseDetail } from './screens/training/ExerciseDetail';
import { SleepForm } from './screens/track/SleepForm';
import { PhotoCompare } from './screens/track/PhotoCompare';
import { Stats } from './screens/track/Stats';
import { Coach } from './screens/track/Coach';
import { DayAnalysis } from './screens/DayAnalysis';
import { Onboarding } from './screens/Onboarding';

function RouteView({ route }: { route: Route }) {
  switch (route.name) {
    case 'addPhoto':
      return <AddPhoto target={route.target} />;
    case 'addBarcode':
      return <AddBarcode target={route.target} />;
    case 'addLabel':
      return <AddLabel target={route.target} />;
    case 'addText':
      return <AddText target={route.target} />;
    case 'addManual':
      return <AddManual target={route.target} />;
    case 'addFavorites':
      return <AddFavorites target={route.target} />;
    case 'settings':
      return <SettingsScreen />;
    case 'containers':
      return <Containers />;
    case 'workout':
      return <WorkoutScreen id={route.id} />;
    case 'exercisePicker':
      return <ExercisePicker title={route.title} onPick={route.onPick} />;
    case 'exerciseLibrary':
      return <ExerciseLibrary />;
    case 'templateEdit':
      return <TemplateEdit id={route.id} />;
    case 'exercise':
      return <ExerciseDetail id={route.id} />;
    case 'sleepForm':
      return <SleepForm date={route.date} />;
    case 'photoCompare':
      return <PhotoCompare />;
    case 'stats':
      return <Stats />;
    case 'coach':
      return <Coach />;
    case 'dayAnalysis':
      return <DayAnalysis date={route.date} />;
  }
}

/** Clé stable par route pour conserver l'état des écrans empilés. */
function routeKey(r: Route, i: number) {
  const extra = 'id' in r && r.id ? r.id : 'date' in r ? r.date : '';
  return `${i}-${r.name}-${extra}`;
}

export function App() {
  const ready = useApp((s) => s.ready);
  const onboarded = useApp((s) => s.settings.onboarded);
  const tab = useApp((s) => s.tab);
  const stack = useApp((s) => s.stack);
  const refreshToday = useApp((s) => s.refreshToday);

  // Changement de jour (minuit) pendant que l'app est ouverte
  useEffect(() => {
    const iv = setInterval(refreshToday, 60_000);
    return () => clearInterval(iv);
  }, [refreshToday]);

  if (!ready) return null;

  return (
    <>
      <div data-tab-scroll className="scroll-y fixed inset-0" key={tab}>
        <div aria-hidden className="ambient pointer-events-none absolute inset-x-0 top-0 h-80" />
        <div className="relative animate-fade-in">
          {tab === 'home' && <Home />}
          {tab === 'journal' && <Journal />}
          {tab === 'training' && <TrainingHome />}
          {tab === 'track' && <TrackHome />}
        </div>
      </div>
      <BottomNav />
      {stack.map((r, i) => (
        <div key={routeKey(r, i)} aria-hidden={i < stack.length - 1}>
          <RouteView route={r} />
        </div>
      ))}
      <AddSheet />
      {!onboarded && <Onboarding />}
      <RestTimerHost />
      <ConfirmHost />
      <CelebrateHost />
      <Toasts />
    </>
  );
}
