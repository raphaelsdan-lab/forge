import { LocalNotifications } from '@capacitor/local-notifications';
import { isNative } from './platform';

/**
 * Notifications locales (aucun serveur) :
 *  - fin du chrono de repos (id 4242) ;
 *  - rappels quotidiens (ids 2000–2999), reprogrammés à chaque ouverture / modification de données.
 */

const REST_ID = 4242;
const REMINDER_MIN = 2000;
const REMINDER_MAX = 2999;
const CH_REST = 'rest_timer';
// v2 : importance haute (bannière visible). L'importance d'un canal Android ne peut pas changer après création.
const CH_REMIND = 'reminders_v2';
let channelsReady = false;
let exactAllowed: boolean | null = null;

async function ensureChannels() {
  if (channelsReady || !isNative) return;
  await LocalNotifications.createChannel({
    id: CH_REST,
    name: 'Fin du temps de repos',
    description: 'Alerte quand le chrono de repos est terminé',
    importance: 4,
    visibility: 1,
    vibration: true,
  }).catch(() => undefined);
  await LocalNotifications.createChannel({
    id: CH_REMIND,
    name: 'Rappels & motivation',
    description: 'Sommeil, créatine, hydratation, bilan du soir, pesée, motivation',
    importance: 4,
    visibility: 1,
    vibration: true,
  }).catch(() => undefined);
  // Ancien canal (importance trop basse) retiré
  await LocalNotifications.deleteChannel({ id: 'reminders' }).catch(() => undefined);
  channelsReady = true;
}

/** Demande l'autorisation de notifier (Android 13+). */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (!isNative) return false;
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
    return p.display === 'granted';
  } catch {
    return false;
  }
}

export async function notificationsGranted(): Promise<boolean> {
  if (!isNative) return false;
  try {
    return (await LocalNotifications.checkPermissions()).display === 'granted';
  } catch {
    return false;
  }
}

/** Alarmes exactes (Android 12+) : nécessaires pour un chrono de repos à la seconde près. */
export async function exactAlarmsAllowed(): Promise<boolean> {
  if (!isNative) return false;
  try {
    exactAllowed = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === 'granted';
  } catch {
    exactAllowed = true; // Android < 12 : toujours autorisé
  }
  return exactAllowed;
}

export async function requestExactAlarms(): Promise<boolean> {
  if (!isNative) return false;
  try {
    exactAllowed = (await LocalNotifications.changeExactNotificationSetting()).exact_alarm === 'granted';
  } catch {
    exactAllowed = false;
  }
  return exactAllowed;
}

/** Fin de repos : utile si l'écran est verrouillé pendant le repos. */
export async function scheduleRestEnd(at: number, exerciseName: string): Promise<void> {
  if (!isNative) return;
  try {
    await ensureChannels();
    if (exactAllowed == null) await exactAlarmsAllowed();
    await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_ID,
          title: 'Repos terminé 💪',
          body: `Série suivante : ${exerciseName}`,
          channelId: CH_REST,
          schedule: { at: new Date(at), allowWhileIdle: true },
          autoCancel: true,
          // Jamais d'ouverture des réglages en pleine séance : exact seulement si déjà autorisé
          isExactNotification: exactAllowed === true,
          extra: { route: 'workout' },
        },
      ],
    });
  } catch {
    /* notifications refusées : le chrono in-app et la vibration restent actifs */
  }
}

export async function cancelRestEnd(): Promise<void> {
  if (!isNative) return;
  await LocalNotifications.cancel({ notifications: [{ id: REST_ID }] }).catch(() => undefined);
}

export interface PlannedReminder {
  id: number; // 2000–2999
  at: Date;
  title: string;
  body: string;
  route?: string;
}

/** Remplace tous les rappels programmés par la nouvelle liste. */
export async function replaceReminders(list: PlannedReminder[]): Promise<void> {
  if (!isNative) return;
  try {
    if (!(await notificationsGranted())) return;
    await ensureChannels();
    if (exactAllowed == null) await exactAlarmsAllowed();
    const pending = await LocalNotifications.getPending();
    const old = pending.notifications.filter((n) => n.id >= REMINDER_MIN && n.id <= REMINDER_MAX).map((n) => ({ id: n.id }));
    if (old.length) await LocalNotifications.cancel({ notifications: old });
    const now = Date.now() + 30_000;
    const future = list.filter((r) => r.at.getTime() > now);
    if (!future.length) return;
    await LocalNotifications.schedule({
      notifications: future.map((r) => ({
        id: r.id,
        title: r.title,
        body: r.body,
        largeBody: r.body,
        channelId: CH_REMIND,
        schedule: { at: r.at, allowWhileIdle: true },
        autoCancel: true,
        // Exact si l'utilisateur a autorisé les alarmes exactes, sinon Android peut décaler de quelques minutes
        isExactNotification: exactAllowed === true,
        extra: { route: r.route ?? 'home' },
      })),
    });
  } catch {
    /* sans gravité : les rappels seront reprogrammés à la prochaine ouverture */
  }
}

/** Notification de test affichée IMMÉDIATEMENT (sans alarme planifiée). */
export async function testNotification(): Promise<void> {
  if (!isNative) return;
  await ensureChannels();
  await LocalNotifications.schedule({
    notifications: [
      {
        id: 2999,
        title: 'Forge 🔥',
        body: 'Les notifications fonctionnent. On lâche rien !',
        channelId: CH_REMIND,
        extra: { route: 'home' },
      },
    ],
  });
}

/** Rappels actuellement programmés (pour vérification dans les réglages). */
export async function pendingRemindersCount(): Promise<number> {
  if (!isNative) return 0;
  try {
    const p = await LocalNotifications.getPending();
    return p.notifications.filter((n) => n.id >= REMINDER_MIN && n.id <= REMINDER_MAX).length;
  } catch {
    return 0;
  }
}

/** Toucher une notification ouvre le bon écran. */
export function onNotificationTap(handler: (route: string) => void) {
  if (!isNative) return;
  LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    const route = (a.notification?.extra as { route?: string } | undefined)?.route;
    if (route) handler(route);
  }).catch(() => undefined);
}
