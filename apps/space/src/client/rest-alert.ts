/**
 * The notice that a rest is over, for when the session is not on screen (ADR-035).
 *
 * **It never asks for permission.** It used to, on the first set of the first session:
 * the system's question appeared mid-workout with no word of why, the worst moment to
 * be answered yes, and Android stops asking after two refusals (TECH-380). Perfil →
 * Avisos asks, with its reasons; until then, or if refused, the notice is simply lost.
 *
 * The only file that touches `expo-notifications`. It schedules a **local** notification
 * on the phone itself: no push, no server, no APNs entitlement. That last part matters
 * beyond tidiness — the library's config plugin would add the push entitlement, and the
 * development signing profile cannot carry it, so the plugin is deliberately not listed.
 *
 * **Nothing here may break the session.** A refused permission, a platform that says no,
 * a scheduling error: each one only loses the notice. The countdown and its vibration
 * belong to the screen and go on regardless.
 */

import { Platform } from 'react-native'

import { restEndNotice, type RestWords } from './rest-lines'

type NotificationsModule = typeof import('expo-notifications')

const CHANNEL = 'rest'

let scheduled: string | undefined
let prepared: Promise<NotificationsModule | undefined> | undefined

/**
 * Loaded on first use, not imported: a build made before the native module existed
 * throws while evaluating it, and that must cost the notice, not the whole app.
 */
function ready(channel: string): Promise<NotificationsModule | undefined> {
  prepared ??= (async () => {
    const Notifications = await import('expo-notifications')
    // In the foreground the screen already says it, and a banner would say it twice.
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    })
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: channel,
        importance: Notifications.AndroidImportance.HIGH,
      })
    }
    return Notifications
  })().catch(() => undefined)
  return prepared
}

/** Asked on every rest, not once: a permission given in Avisos counts from the next one. */
async function permitted(Notifications: NotificationsModule): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync().catch(() => undefined)
  return current?.granted === true
}

/** Replaces whatever was scheduled with a notice when this rest ends, in the words given. */
export async function announceRestEnd(
  endsAt: number,
  movement: string,
  words: RestWords,
): Promise<void> {
  await cancelRestEnd()
  const seconds = Math.round((endsAt - Date.now()) / 1000)
  if (seconds < 1) return
  const Notifications = await ready(words.channel)
  if (!Notifications || !(await permitted(Notifications))) return
  try {
    scheduled = await Notifications.scheduleNotificationAsync({
      content: { ...restEndNotice(movement, endsAt / 1000, words), sound: true },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds,
        ...(Platform.OS === 'android' ? { channelId: CHANNEL } : {}),
      },
    })
  } catch {
    scheduled = undefined
  }
}

/** Skipped, restarted or over on screen: the notice it had is no longer true. */
export async function cancelRestEnd(): Promise<void> {
  const identifier = scheduled
  scheduled = undefined
  if (!identifier) return
  // Only something already scheduled is cancelled, so the module is already prepared.
  const Notifications = await prepared
  await Notifications?.cancelScheduledNotificationAsync(identifier).catch(() => undefined)
}
