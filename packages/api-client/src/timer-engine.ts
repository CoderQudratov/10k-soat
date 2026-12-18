import { computeSessionDurations, type TimerEventInput } from '@10k-soat/domain';
import type { FocusEventType, FocusSessionStatus } from '@10k-soat/contracts';

export interface HydratedSessionSnapshot {
  id: string;
  userSkillId: string;
  status: FocusSessionStatus;
  events: Array<{ eventType: FocusEventType; occurredAt: string }>;
}

/**
 * Computes deterministic live elapsed timer metrics from server-authoritative events
 * and wall-clock time (`now`). Survives browser reloads and mobile backgrounding without
 * accumulating drift or counting pause/break time as focused practice.
 */
export function computeLiveSessionMetrics(
  snapshot: HydratedSessionSnapshot,
  now: Date = new Date(),
) {
  const inputs: TimerEventInput[] = snapshot.events.map((e) => ({
    eventType: e.eventType,
    occurredAt: new Date(e.occurredAt),
  }));
  return computeSessionDurations(inputs, now);
}
