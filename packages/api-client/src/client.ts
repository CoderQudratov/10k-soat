import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  CompleteFocusSessionDto,
  CreateGoalDto,
  CreateJournalDto,
  CreateManualSessionDto,
  CreateTaskDto,
  CreateUserSkillDto,
  DeviceInput,
  ListFocusSessionsQuery,
  ListJournalQuery,
  ListNotificationsQuery,
  ListTasksQuery,
  LoginDto,
  RegisterDto,
  SessionTransitionDto,
  SkillCatalogQuery,
  StartFocusSessionDto,
  SyncPullQuery,
  SyncPushDto,
  UpdateGoalDto,
  UpdateJournalDto,
  UpdateProfileDto,
  UpdateSettingsDto,
  UpdateTaskDto,
  UpdateUserDto,
  UpdateUserSkillDto,
} from '@10k-soat/contracts';
import type {
  AchievementItemResponse,
  ActiveSessionResponse,
  AnalyticsOverviewResponse,
  AnalyticsTrendsResponse,
  AuthSessionItemResponse,
  CalendarDayDetailResponse,
  CalendarHeatmapResponse,
  CompleteSessionResponse,
  DeviceResponse,
  FocusSessionDetailResponse,
  FocusSessionResponse,
  GoalResponse,
  GoalWithProgressResponse,
  JournalEntryResponse,
  NotificationsListResponse,
  PracticeTaskResponse,
  SkillAnalyticsResponse,
  SkillCatalogItem,
  SkillCategoryResponse,
  StreaksResponse,
  UserMeResponse,
  UserProfileResponse,
  UserSettingsResponse,
  UserSkillResponse,
} from './types.js';
import { NetworkError } from './offline.js';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface TokenStorage {
  getTokens(): Promise<AuthTokens | null>;
  setTokens(tokens: AuthTokens): Promise<void>;
  clearTokens(): Promise<void>;
}

export class MemoryTokenStorage implements TokenStorage {
  private tokens: AuthTokens | null = null;

  async getTokens(): Promise<AuthTokens | null> {
    return this.tokens;
  }

  async setTokens(tokens: AuthTokens): Promise<void> {
    this.tokens = tokens;
  }

  async clearTokens(): Promise<void> {
    this.tokens = null;
  }
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: string,
    public readonly details?: unknown,
    public readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export interface TenKSoatClientOptions {
  baseUrl: string;
  tokenStorage: TokenStorage;
  fetchImpl?: typeof fetch;
  onUnauthorized?: () => void;
}

function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      sp.set(k, String(v));
    }
  }
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export class TenKSoatClient {
  private readonly baseUrl: string;
  private readonly tokenStorage: TokenStorage;
  private readonly fetchImpl: typeof fetch;
  private readonly onUnauthorized?: () => void;
  private refreshPromise: Promise<AuthTokens | null> | null = null;

  constructor(options: TenKSoatClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.tokenStorage = options.tokenStorage;
    this.fetchImpl = options.fetchImpl ?? ((...args) => fetch(...args));
    this.onUnauthorized = options.onUnauthorized;
  }

  async request<T>(
    path: string,
    init: RequestInit & { skipAuth?: boolean; idempotencyKey?: string } = {},
  ): Promise<ApiSuccessResponse<T>> {
    const tokens = init.skipAuth ? null : await this.tokenStorage.getTokens();
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (tokens?.accessToken && !init.skipAuth) {
      headers.set('Authorization', `Bearer ${tokens.accessToken}`);
    }
    if (init.idempotencyKey) {
      headers.set('Idempotency-Key', init.idempotencyKey);
    }

    const url = `${this.baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const res = await this.send(url, { ...init, headers });

    if (res.status === 401 && !init.skipAuth && tokens?.refreshToken) {
      const refreshed = await this.refreshWithMutex();
      if (refreshed) {
        const retryHeaders = new Headers(init.headers);
        if (!retryHeaders.has('Content-Type') && init.body) {
          retryHeaders.set('Content-Type', 'application/json');
        }
        retryHeaders.set('Authorization', `Bearer ${refreshed.accessToken}`);
        if (init.idempotencyKey) {
          retryHeaders.set('Idempotency-Key', init.idempotencyKey);
        }
        const retryRes = await this.send(url, { ...init, headers: retryHeaders });
        return this.parseResponse<T>(retryRes);
      }
      this.onUnauthorized?.();
    }

    return this.parseResponse<T>(res);
  }

  private async send(url: string, init: RequestInit): Promise<Response> {
    try {
      return await this.fetchImpl(url, init);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') throw err;
      throw new NetworkError(
        err instanceof Error ? err.message : 'Network request failed',
        { cause: err },
      );
    }
  }

  private async refreshWithMutex(): Promise<AuthTokens | null> {
    if (!this.refreshPromise) {
      this.refreshPromise = (async () => {
        try {
          const current = await this.tokenStorage.getTokens();
          if (!current?.refreshToken) return null;

          const res = await this.fetchImpl(`${this.baseUrl}/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken: current.refreshToken }),
          });
          if (!res.ok) {
            await this.tokenStorage.clearTokens();
            return null;
          }
          const payload = (await res.json()) as ApiSuccessResponse<{
            tokens: AuthTokens;
          }>;
          const next = payload.data.tokens;
          await this.tokenStorage.setTokens(next);
          return next;
        } catch {
          return null;
        } finally {
          this.refreshPromise = null;
        }
      })();
    }
    return this.refreshPromise;
  }

  private async parseResponse<T>(res: Response): Promise<ApiSuccessResponse<T>> {
    if (res.status === 204) {
      return { data: undefined as T };
    }
    const text = await res.text();
    const json = text ? (JSON.parse(text) as unknown) : {};

    if (!res.ok) {
      const errObj = json as Partial<ApiErrorResponse>;
      const e = errObj.error;
      throw new ApiClientError(
        e?.message ?? `Request failed with status ${res.status}`,
        e?.statusCode ?? res.status,
        e?.code ?? 'HTTP_ERROR',
        e?.details,
        e?.requestId,
      );
    }

    return json as ApiSuccessResponse<T>;
  }

  // --- Auth ---
  async register(dto: RegisterDto) {
    const res = await this.request<{
      user: UserMeResponse;
      deviceId: string | null;
      tokens: AuthTokens;
      verificationTokenPreview?: string;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(dto),
      skipAuth: true,
    });
    await this.tokenStorage.setTokens(res.data.tokens);
    return res.data;
  }

  async login(dto: LoginDto) {
    const res = await this.request<{
      user: UserMeResponse;
      deviceId: string | null;
      tokens: AuthTokens;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(dto),
      skipAuth: true,
    });
    await this.tokenStorage.setTokens(res.data.tokens);
    return res.data;
  }

  async logout() {
    const tokens = await this.tokenStorage.getTokens();
    try {
      await this.request('/auth/logout', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: tokens?.refreshToken }),
      });
    } finally {
      await this.tokenStorage.clearTokens();
    }
  }

  async logoutAll() {
    const res = await this.request<{ revokedSessions: number }>('/auth/logout-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    await this.tokenStorage.clearTokens();
    return res;
  }

  listAuthSessions() {
    return this.request<AuthSessionItemResponse[]>('/auth/sessions');
  }

  revokeAuthSession(id: string) {
    return this.request<void>(`/auth/sessions/${id}`, { method: 'DELETE' });
  }

  requestEmailVerification() {
    return this.request<{ sent: boolean; tokenPreview?: string }>('/auth/verify-email/request', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  confirmEmailVerification(token: string) {
    return this.request<{ verified: boolean }>('/auth/verify-email/confirm', {
      method: 'POST',
      body: JSON.stringify({ token }),
      skipAuth: true,
    });
  }

  requestPasswordReset(email: string) {
    return this.request<{ accepted: boolean; tokenPreview?: string }>(
      '/auth/password-reset/request',
      {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuth: true,
      },
    );
  }

  confirmPasswordReset(token: string, newPassword: string) {
    return this.request<{ reset: boolean }>('/auth/password-reset/confirm', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
      skipAuth: true,
    });
  }

  // --- Users, Profile, Settings, Devices ---
  getMe() {
    return this.request<UserMeResponse>('/users/me');
  }

  updateMe(dto: UpdateUserDto) {
    return this.request<UserMeResponse>('/users/me', {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  async deleteMe() {
    await this.request<void>('/users/me', { method: 'DELETE' });
    await this.tokenStorage.clearTokens();
  }

  getProfile() {
    return this.request<UserProfileResponse>('/profiles/me');
  }

  updateProfile(dto: UpdateProfileDto) {
    return this.request<UserProfileResponse>('/profiles/me', {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  getSettings() {
    return this.request<UserSettingsResponse>('/settings');
  }

  updateSettings(dto: UpdateSettingsDto) {
    return this.request<UserSettingsResponse>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  listDevices() {
    return this.request<DeviceResponse[]>('/users/me/devices');
  }

  registerDevice(dto: DeviceInput) {
    return this.request<DeviceResponse>('/users/me/devices', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  removeDevice(id: string) {
    return this.request<void>(`/users/me/devices/${id}`, { method: 'DELETE' });
  }

  // --- Skills & Goals ---
  getSkillCategories() {
    return this.request<SkillCategoryResponse[]>('/skills/categories', { skipAuth: true });
  }

  getSkillCatalog(query?: string | SkillCatalogQuery) {
    const params =
      typeof query === 'string'
        ? { q: query }
        : { q: query?.q, categoryId: query?.categoryId };
    return this.request<SkillCatalogItem[]>(`/skills/catalog${buildQueryString(params)}`);
  }

  listUserSkills() {
    return this.request<UserSkillResponse[]>('/skills');
  }

  getUserSkill(id: string) {
    return this.request<UserSkillResponse>(`/skills/${id}`);
  }

  createUserSkill(dto: CreateUserSkillDto) {
    return this.request<UserSkillResponse>('/skills', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  updateUserSkill(id: string, dto: UpdateUserSkillDto) {
    return this.request<UserSkillResponse>(`/skills/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  deleteUserSkill(id: string) {
    return this.request<void>(`/skills/${id}`, { method: 'DELETE' });
  }

  listGoals() {
    return this.request<GoalWithProgressResponse[]>('/goals/progress');
  }

  createGoal(dto: CreateGoalDto) {
    return this.request<GoalResponse>('/goals', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  updateGoal(id: string, dto: UpdateGoalDto) {
    return this.request<GoalResponse>(`/goals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  deleteGoal(id: string) {
    return this.request<void>(`/goals/${id}`, { method: 'DELETE' });
  }

  // --- Focus Sessions ---
  getActiveSession() {
    return this.request<ActiveSessionResponse | null>('/focus-sessions/active');
  }

  listSessions(query: Partial<ListFocusSessionsQuery> = {}) {
    return this.request<FocusSessionResponse[]>(
      `/focus-sessions${buildQueryString({
        cursor: query.cursor,
        limit: query.limit,
        userSkillId: query.userSkillId,
        status: query.status,
        mode: query.mode,
        from: query.from,
        to: query.to,
      })}`,
    );
  }

  getSession(id: string) {
    return this.request<FocusSessionDetailResponse>(`/focus-sessions/${id}`);
  }

  startSession(dto: StartFocusSessionDto) {
    return this.request<FocusSessionResponse>('/focus-sessions/start', {
      method: 'POST',
      body: JSON.stringify(dto),
      idempotencyKey: dto.idempotencyKey,
    });
  }

  pauseSession(id: string, dto: SessionTransitionDto = {}) {
    return this.request<FocusSessionResponse>(`/focus-sessions/${id}/pause`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  resumeSession(id: string, dto: SessionTransitionDto = {}) {
    return this.request<FocusSessionResponse>(`/focus-sessions/${id}/resume`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  startBreak(id: string, dto: SessionTransitionDto = {}) {
    return this.request<FocusSessionResponse>(`/focus-sessions/${id}/break/start`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  endBreak(id: string, dto: SessionTransitionDto = {}) {
    return this.request<FocusSessionResponse>(`/focus-sessions/${id}/break/end`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  completeSession(id: string, dto: CompleteFocusSessionDto = {}) {
    return this.request<CompleteSessionResponse>(`/focus-sessions/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  abandonSession(id: string, dto: SessionTransitionDto = {}) {
    return this.request<FocusSessionResponse>(`/focus-sessions/${id}/abandon`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  discardSession(id: string, dto: SessionTransitionDto = {}) {
    return this.request<FocusSessionResponse>(`/focus-sessions/${id}/discard`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  createManualSession(dto: CreateManualSessionDto) {
    return this.request<{ session: FocusSessionResponse; duplicate: boolean }>(
      '/focus-sessions/manual',
      {
        method: 'POST',
        body: JSON.stringify(dto),
        idempotencyKey: dto.idempotencyKey,
      },
    );
  }

  // --- Journal ---
  listJournals(query: Partial<ListJournalQuery> = {}) {
    return this.request<JournalEntryResponse[]>(
      `/journal${buildQueryString({
        cursor: query.cursor,
        limit: query.limit,
        userSkillId: query.userSkillId,
        focusSessionId: query.focusSessionId,
        tag: query.tag,
        from: query.from,
        to: query.to,
      })}`,
    );
  }

  getJournal(id: string) {
    return this.request<JournalEntryResponse>(`/journal/${id}`);
  }

  createJournal(dto: CreateJournalDto) {
    return this.request<JournalEntryResponse>('/journal', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  updateJournal(id: string, dto: UpdateJournalDto) {
    return this.request<JournalEntryResponse>(`/journal/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  deleteJournal(id: string) {
    return this.request<void>(`/journal/${id}`, { method: 'DELETE' });
  }

  // --- Analytics, Calendar, Streaks, Achievements, Notifications ---
  getAnalyticsOverview() {
    return this.request<AnalyticsOverviewResponse>('/analytics/overview');
  }

  getSkillAnalytics(userSkillId: string) {
    return this.request<SkillAnalyticsResponse>(`/analytics/skills/${userSkillId}`);
  }

  getAnalyticsTrends(days = 30, userSkillId?: string) {
    return this.request<AnalyticsTrendsResponse>(
      `/analytics/trends${buildQueryString({ days, userSkillId })}`,
    );
  }

  getCalendarHeatmap(params: { from?: string; to?: string; userSkillId?: string } = {}) {
    return this.request<CalendarHeatmapResponse>(
      `/calendar/heatmap${buildQueryString(params)}`,
    );
  }

  getCalendarDay(date: string) {
    return this.request<CalendarDayDetailResponse>(`/calendar/day/${date}`);
  }

  getStreaks() {
    return this.request<StreaksResponse>('/streaks');
  }

  listAchievements() {
    return this.request<AchievementItemResponse[]>('/achievements');
  }

  listNotifications(query: Partial<ListNotificationsQuery> = {}) {
    return this.request<NotificationsListResponse>(
      `/notifications${buildQueryString({
        cursor: query.cursor,
        limit: query.limit,
        unreadOnly: query.unreadOnly,
      })}`,
    );
  }

  markNotificationRead(id: string) {
    return this.request<unknown>(`/notifications/${id}/read`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  }

  markAllNotificationsRead() {
    return this.request<{ markedCount: number }>('/notifications/read-all', {
      method: 'POST',
      body: JSON.stringify({}),
    });
  }

  // --- Tasks & Work Planner ---
  listTasks(query: Partial<ListTasksQuery> = {}) {
    return this.request<PracticeTaskResponse[]>(
      `/tasks${buildQueryString({
        status: query.status,
        priority: query.priority,
        userSkillId: query.userSkillId,
        plannedDate: query.plannedDate,
        from: query.from,
        to: query.to,
        includeCompleted: query.includeCompleted,
        limit: query.limit,
      })}`,
    );
  }

  getTask(id: string) {
    return this.request<PracticeTaskResponse>(`/tasks/${id}`);
  }

  createTask(dto: CreateTaskDto) {
    return this.request<PracticeTaskResponse>('/tasks', {
      method: 'POST',
      body: JSON.stringify(dto),
      idempotencyKey: dto.idempotencyKey,
    });
  }

  updateTask(id: string, dto: UpdateTaskDto) {
    return this.request<PracticeTaskResponse>(`/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  deleteTask(id: string) {
    return this.request<void>(`/tasks/${id}`, { method: 'DELETE' });
  }

  // --- Sync ---
  pushSync(dto: SyncPushDto) {
    return this.request<{ receipts: unknown[]; serverTimestamp: string }>('/sync/push', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  pullSync(query: SyncPullQuery = {}) {
    return this.request<unknown>(
      `/sync/pull${buildQueryString({ deviceId: query.deviceId, cursor: query.cursor })}`,
    );
  }
}
