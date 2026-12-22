import type { PracticeTaskResponse } from '@10k-soat/api-client';
import { computeTaskReminderTimestamp, decodeTaskDescription } from '@10k-soat/domain';
import { getDesktopBridge } from './desktop-runtime.js';

const firedSet = new Set<string>();

export function checkAndFireDesktopTaskReminders(tasks: PracticeTaskResponse[]): void {
  const now = Date.now();
  const bridge = getDesktopBridge();

  for (const task of tasks) {
    if (task.status === 'DONE' || task.status === 'ARCHIVED') continue;
    const meta = decodeTaskDescription(task.description);
    if (!meta.scheduledTime || !meta.reminderEnabled) continue;
    const triggerMs = computeTaskReminderTimestamp(task.plannedDate, meta.scheduledTime);
    if (!triggerMs) continue;
    if (now >= triggerMs && now - triggerMs <= 10 * 60_000) {
      const key = `${task.id}:${task.plannedDate}:${meta.scheduledTime}`;
      if (!firedSet.has(key)) {
        firedSet.add(key);
        void bridge.showNotification({
          title: `Time to focus (${meta.scheduledTime})`,
          body: task.title,
        });
      }
    }
  }
}
