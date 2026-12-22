'use client';

import type { PracticeTaskResponse } from '@10k-soat/api-client';
import { computeTaskReminderTimestamp, decodeTaskDescription } from '@10k-soat/domain';

export type WebPermissionLabel = 'granted' | 'denied' | 'default' | 'unsupported';

const FIRED_KEY = 'tenksoat_web_fired_reminders_v1';

export function getWebNotificationPermission(): WebPermissionLabel {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return window.Notification.permission;
}

export async function requestWebNotificationPermission(): Promise<WebPermissionLabel> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (window.Notification.permission === 'granted') return 'granted';
  try {
    return await window.Notification.requestPermission();
  } catch {
    return window.Notification.permission;
  }
}

export function playSoftReminderChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.16);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore audio errors
  }
}

export function showWebNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (window.Notification.permission !== 'granted') return false;
  try {
    new window.Notification(title, { body });
    playSoftReminderChime();
    return true;
  } catch {
    return false;
  }
}

function loadFiredSet(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(FIRED_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveFiredSet(set: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const recent = [...set].slice(-200);
    window.localStorage.setItem(FIRED_KEY, JSON.stringify(recent));
  } catch {
    // Ignore storage errors
  }
}

export function checkAndFireWebTaskReminders(tasks: PracticeTaskResponse[]): void {
  if (getWebNotificationPermission() !== 'granted') return;
  const now = Date.now();
  const fired = loadFiredSet();
  let changed = false;

  for (const task of tasks) {
    if (task.status === 'DONE' || task.status === 'ARCHIVED') continue;
    const meta = decodeTaskDescription(task.description);
    if (!meta.scheduledTime || !meta.reminderEnabled) continue;
    const triggerMs = computeTaskReminderTimestamp(task.plannedDate, meta.scheduledTime);
    if (!triggerMs) continue;
    // Fire within a 10-minute grace window after scheduled time
    if (now >= triggerMs && now - triggerMs <= 10 * 60_000) {
      const key = `${task.id}:${task.plannedDate}:${meta.scheduledTime}`;
      if (!fired.has(key)) {
        fired.add(key);
        changed = true;
        showWebNotification(`Time to focus (${meta.scheduledTime})`, task.title);
      }
    }
  }

  if (changed) saveFiredSet(fired);
}
