import { isRunningInExpoGo } from 'expo';
import { Platform } from 'react-native';

const CHANNEL = 'rest-timer';
const ID = 'rest-timer';
const supported = Platform.OS === 'android' && !isRunningInExpoGo();
// Loaded on demand: importing it inside Expo Go on Android throws, because push was removed there.
const load = () => import('expo-notifications');

/** Alerts at the end of a rest even with the screen off. Without permission the in-app timer still runs. */
export async function scheduleRestAlert(seconds: number, next: string): Promise<void> {
  if (!supported) return;
  try {
    const N = await load();
    // Android 13 shows the permission prompt only once a channel exists.
    await N.setNotificationChannelAsync(CHANNEL, { name: 'Rest timer', importance: N.AndroidImportance.HIGH, vibrationPattern: [0, 250, 150, 250] });
    let permission = await N.getPermissionsAsync();
    if (!permission.granted && permission.canAskAgain) permission = await N.requestPermissionsAsync();
    if (!permission.granted) return;
    await N.cancelScheduledNotificationAsync(ID);
    await N.scheduleNotificationAsync({
      identifier: ID,
      content: { title: 'Rest is over', body: next },
      // Phones delay ordinary alarms by minutes to save battery, which makes a rest timer useless.
      trigger: { type: N.SchedulableTriggerInputTypes.DATE, date: Date.now() + Math.max(1, seconds) * 1000, channelId: CHANNEL, delivery: 'alarmClock' },
    });
  } catch (e) {
    console.warn('Rest alert not scheduled', e);
  }
}

export async function cancelRestAlert(): Promise<void> {
  if (!supported) return;
  try { await (await load()).cancelScheduledNotificationAsync(ID); } catch { /* nothing was scheduled */ }
}
