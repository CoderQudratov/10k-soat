import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import type { PracticeTaskResponse } from '@10k-soat/api-client';
import { computeTaskReminderTimestamp, decodeTaskDescription } from '@10k-soat/domain';

const CHANNEL_ID = 'tenk-reminders';
const TASK_REMINDER_KIND = 'task-reminder';
const FOCUS_COMPLETE_KIND = 'focus-complete';

let configured = false;

function isExpoGo(): boolean {
  return Constants.executionEnvironment === 'storeClient';
}

export function initMobileNotifications(): void {
  if (configured || Platform.OS === 'web') return;
  configured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      void Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: '10K SOAT Reminders',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: '#4F9A66',
        sound: 'default',
      }).catch(() => {});
    }
  } catch {
    // Ignore notification handler init errors on unsupported simulators
  }
}

export type PermissionLabel = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export async function getMobileNotificationPermission(): Promise<PermissionLabel> {
  if (Platform.OS === 'web') return 'unavailable';
  initMobileNotifications();
  try {
    const res = await Notifications.getPermissionsAsync();
    if (res.granted) return 'granted';
    return res.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function requestMobileNotificationPermission(): Promise<PermissionLabel> {
  if (Platform.OS === 'web') return 'unavailable';
  initMobileNotifications();
  try {
    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return 'granted';
    const requested = await Notifications.requestPermissionsAsync();
    if (requested.granted) return 'granted';
    return requested.canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'unavailable';
  }
}

export async function sendMobileTestNotification(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  initMobileNotifications();
  const perm = await requestMobileNotificationPermission();
  if (perm !== 'granted') return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '10K SOAT Reminders Active',
        body: isExpoGo()
          ? 'Local task and timer reminders are ready in Expo Go.'
          : 'Push and local task reminders are ready on this device.',
        sound: 'default',
        data: { kind: 'test' },
      },
      trigger: null,
    });
    return true;
  } catch {
    return false;
  }
}

export async function syncMobileTaskReminders(tasks: PracticeTaskResponse[]): Promise<number> {
  if (Platform.OS === 'web') return 0;
  initMobileNotifications();
  try {
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return 0;

    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content.data?.kind === TASK_REMINDER_KIND) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier).catch(() => {});
      }
    }

    const now = Date.now();
    const candidates: Array<{ task: PracticeTaskResponse; time: string; triggerMs: number }> = [];
    for (const task of tasks) {
      if (task.status === 'DONE' || task.status === 'ARCHIVED') continue;
      const meta = decodeTaskDescription(task.description);
      if (!meta.scheduledTime || !meta.reminderEnabled) continue;
      const triggerMs = computeTaskReminderTimestamp(task.plannedDate, meta.scheduledTime);
      if (triggerMs && triggerMs > now + 5_000) {
        candidates.push({ task, time: meta.scheduledTime, triggerMs });
      }
    }

    candidates.sort((a, b) => a.triggerMs - b.triggerMs);
    const limited = candidates.slice(0, 40);

    for (const c of limited) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: `Time to focus (${c.time})`,
          body: c.task.title,
          sound: 'default',
          data: { kind: TASK_REMINDER_KIND, taskId: c.task.id },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(c.triggerMs),
          channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
        },
      }).catch(() => {});
    }

    return limited.length;
  } catch {
    return 0;
  }
}

export async function scheduleMobileFocusCompletionNotification(
  secondsRemaining: number,
  skillName: string,
): Promise<void> {
  if (Platform.OS === 'web' || secondsRemaining < 15) return;
  initMobileNotifications();
  try {
    await cancelMobileFocusCompletionNotification();
    const perm = await Notifications.getPermissionsAsync();
    if (!perm.granted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Focus target complete!',
        body: `Great session on ${skillName}. Keep flowing or save your progress.`,
        sound: 'default',
        data: { kind: FOCUS_COMPLETE_KIND },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.round(secondsRemaining),
        channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
      },
    }).catch(() => {});
  } catch {
    // Ignore scheduling errors
  }
}

export async function cancelMobileFocusCompletionNotification(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.content.data?.kind === FOCUS_COMPLETE_KIND) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier).catch(() => {});
      }
    }
  } catch {
    // Ignore cancellation errors
  }
}
