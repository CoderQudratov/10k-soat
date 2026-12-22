import type {
  AchievementCategory,
  DevicePlatform,
  FocusEventType,
  FocusMode,
  FocusSessionSource,
  FocusSessionStatus,
  GoalStatus,
  GoalType,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  TaskPriority,
  TaskStatus,
  UserRole,
  UserSkillStatus,
  UserStatus,
} from '@10k-soat/contracts';
import type {
  GoalProgressResult,
  MasteryProgressResult,
  StreakCalculationResult,
} from '@10k-soat/domain';

export interface UserProfileResponse {
  id: string;
  userId: string;
  displayName: string;
  username: string | null;
  bio: string | null;
  avatarUrl: string | null;
  timezone: string;
  locale: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserSettingsResponse {
  id: string;
  userId: string;
  defaultFocusMode: FocusMode;
  pomodoroWorkMinutes: number;
  pomodoroBreakMinutes: number;
  deepWorkMinutes: number;
  dailyTargetMinutes: number;
  weekStartsOn: number;
  notificationsEnabled: boolean;
  pushNotificationsEnabled: boolean;
  emailDigestEnabled: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserMeResponse {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerifiedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  profile: UserProfileResponse | null;
  settings: UserSettingsResponse | null;
}

export interface DeviceResponse {
  id: string;
  userId: string;
  deviceIdentifier: string;
  platform: DevicePlatform;
  name: string;
  appVersion: string | null;
  pushToken: string | null;
  lastSeenAt: string;
  createdAt: string;
}

export interface AuthSessionItemResponse {
  id: string;
  device: Pick<DeviceResponse, 'id' | 'name' | 'platform' | 'lastSeenAt'> | null;
  userAgent: string | null;
  ipAddress: string | null;
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export interface SkillSubcategoryResponse {
  id: string;
  categoryId: string;
  slug: string;
  name: string;
}

export interface SkillCategoryResponse {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  displayOrder: number;
  subcategories: SkillSubcategoryResponse[];
}

export interface SkillCatalogItem {
  id: string;
  categoryId: string | null;
  subcategoryId: string | null;
  slug: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  category: { id: string; slug: string; name: string } | null;
  subcategory: { id: string; slug: string; name: string } | null;
}

export interface UserSkillResponse {
  id: string;
  userId: string;
  skillId: string;
  customName: string | null;
  displayName: string;
  description: string | null;
  colorHex: string | null;
  targetHours: number;
  totalFocusedSeconds: number;
  totalSessionsCount: number;
  currentLevel: number;
  status: UserSkillStatus;
  version: number;
  startedAt: string;
  lastPracticedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  skill: {
    id: string;
    slug: string;
    name: string;
    category: { id: string; slug: string; name: string } | null;
  };
  mastery: MasteryProgressResult;
}

export interface GoalResponse {
  id: string;
  userId: string;
  userSkillId: string | null;
  title: string;
  type: GoalType;
  targetMinutes: number;
  status: GoalStatus;
  createdAt: string;
  updatedAt: string;
}

export interface GoalWithProgressResponse extends GoalResponse {
  progress: GoalProgressResult;
}

export interface FocusSessionEventResponse {
  id: string;
  focusSessionId: string;
  deviceId: string | null;
  eventType: FocusEventType;
  occurredAt: string;
  metadata?: unknown;
}

export interface FocusSessionResponse {
  id: string;
  userId: string;
  userSkillId: string;
  deviceId: string | null;
  mode: FocusMode;
  status: FocusSessionStatus;
  source: FocusSessionSource;
  plannedDurationSeconds: number | null;
  startedAt: string;
  endedAt: string | null;
  focusedSeconds: number;
  pausedSeconds: number;
  breakSeconds: number;
  interruptionCount: number;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  userSkill?: {
    id: string;
    customName: string | null;
    skill: { name: string };
  };
  events?: FocusSessionEventResponse[];
}

export interface ActiveSessionResponse extends FocusSessionResponse {
  events: FocusSessionEventResponse[];
  userSkill: {
    id: string;
    customName: string | null;
    targetHours: number;
    skill: { name: string };
  };
  liveMetrics: {
    focusedSeconds: number;
    pausedSeconds: number;
    breakSeconds: number;
    interruptionCount: number;
    currentPhase: 'FOCUSED' | 'PAUSED' | 'BREAK' | 'ENDED';
  };
}

export interface JournalEntryResponse {
  id: string;
  userId: string;
  userSkillId: string | null;
  focusSessionId: string | null;
  title: string;
  notes: string;
  outcomes: string | null;
  moodRating: number | null;
  energyRating: number | null;
  tags: string[];
  version: number;
  createdAt: string;
  updatedAt: string;
  userSkill?: {
    id: string;
    customName: string | null;
    skill: { name: string };
  } | null;
}

export interface FocusSessionDetailResponse extends FocusSessionResponse {
  events: FocusSessionEventResponse[];
  journal: JournalEntryResponse | null;
}

export interface CompleteSessionResponse {
  session: FocusSessionResponse;
  rollup: {
    newlyUnlockedAchievements: Array<{ id: string; code: string; name: string; description: string }>;
    newlyCrossedMilestones: number[];
    globalStreak: StreakCalculationResult;
  };
}

export interface AnalyticsOverviewResponse {
  totalFocusedSeconds: number;
  totalFocusedHours: number;
  totalCompletedSessions: number;
  totalJournalEntries: number;
  activeSkillsCount: number;
  last7DaysFocusedSeconds: number;
  last30DaysFocusedSeconds: number;
  streak: StreakCalculationResult;
  topSkills: Array<{
    id: string;
    name: string;
    totalFocusedSeconds: number;
    targetHours: number;
    mastery: MasteryProgressResult;
  }>;
}

export interface SkillAnalyticsResponse {
  userSkillId: string;
  name: string;
  mastery: MasteryProgressResult;
  streak: StreakCalculationResult;
  modeDistribution: Array<{
    mode: FocusMode;
    focusedSeconds: number;
    sessionsCount: number;
  }>;
  dailySeries: Array<{
    date: string;
    focusedSeconds: number;
    sessionsCount: number;
  }>;
}

export interface AnalyticsTrendsResponse {
  from: string;
  to: string;
  days: number;
  series: Array<{
    date: string;
    focusedSeconds: number;
    sessionsCount: number;
  }>;
}

export interface CalendarHeatmapResponse {
  from: string;
  to: string;
  days: Array<{
    date: string;
    focusedSeconds: number;
    sessionsCount: number;
  }>;
}

export interface CalendarDayDetailResponse {
  date: string;
  summary: {
    totalFocusedSeconds: number;
    sessionsCount: number;
    journalEntriesCount: number;
  };
  skills: Array<{
    id: string;
    userSkillId: string;
    totalFocusedSeconds: number;
    sessionsCount: number;
    userSkill: { id: string; customName: string | null; skill: { name: string } };
  }>;
  sessions: FocusSessionResponse[];
  journals: JournalEntryResponse[];
}

export interface StreaksResponse {
  todayLocalDate: string;
  timezone: string;
  global: StreakCalculationResult;
  skills: Array<
    StreakCalculationResult & {
      userSkillId: string;
      skillName: string;
    }
  >;
}

export interface AchievementItemResponse {
  id: string;
  code: string;
  name: string;
  description: string;
  category: AchievementCategory;
  thresholdValue: number;
  badgeIcon: string | null;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface NotificationItemResponse {
  id: string;
  userId: string;
  type: NotificationType;
  channel: NotificationChannel;
  status: NotificationStatus;
  title: string;
  body: string;
  payload: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationsListResponse {
  items: NotificationItemResponse[];
  unreadCount: number;
}

export interface PracticeTaskResponse {
  id: string;
  userId: string;
  userSkillId: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  plannedDate: string | null;
  estimatedMinutes: number | null;
  completedAt: string | null;
  sortOrder: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  userSkill?: {
    id: string;
    customName: string | null;
    colorHex: string | null;
    skill: { id: string; name: string; slug: string };
  } | null;
}
