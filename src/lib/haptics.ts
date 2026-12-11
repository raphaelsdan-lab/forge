import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { isNative } from './platform';

let enabled = true;
export function setHapticsEnabled(v: boolean) {
  enabled = v;
}

const run = (fn: () => Promise<unknown>) => {
  if (!enabled || !isNative) return;
  fn().catch(() => undefined);
};

export const haptic = {
  tap: () => run(() => Haptics.impact({ style: ImpactStyle.Light })),
  medium: () => run(() => Haptics.impact({ style: ImpactStyle.Medium })),
  heavy: () => run(() => Haptics.impact({ style: ImpactStyle.Heavy })),
  select: () => run(() => Haptics.selectionChanged()),
  success: () => run(() => Haptics.notification({ type: NotificationType.Success })),
  warning: () => run(() => Haptics.notification({ type: NotificationType.Warning })),
  error: () => run(() => Haptics.notification({ type: NotificationType.Error })),
  /** Vibration longue (fin de repos) : ignore le réglage « discret » car c'est une alerte utile. */
  alarm: () => {
    if (!isNative) return;
    Haptics.vibrate({ duration: 450 })
      .then(() => new Promise((r) => setTimeout(r, 250)))
      .then(() => Haptics.vibrate({ duration: 450 }))
      .catch(() => undefined);
  },
};
