import type {
  ApiErrorResponse,
  ApiSuccessResponse,
  CompleteFocusSessionDto,
  CreateGoalDto,
  CreateJournalDto,
  CreateManualSessionDto,
  CreateUserSkillDto,
  DeviceInput,
  LoginDto,
  RegisterDto,
  SessionTransitionDto,
  StartFocusSessionDto,
  SyncPullQuery,
  SyncPushDto,
  UpdateGoalDto,
  UpdateJournalDto,
  UpdateProfileDto,
  UpdateSettingsDto,
  UpdateUserSkillDto,
} from '@10k-soat/contracts';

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
    const res = await this.fetchImpl(url, { ...init, headers });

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
        const retryRes = await this.fetchImpl(url, { ...init, headers: retryHeaders });
        return this.parseResponse<T>(retryRes);
      }
      this.onUnauthorized?.();
    }

    return this.parseResponse<T>(res);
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
    const res = await this.request<{ user: unknown; tokens: AuthTokens }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(dto),
      skipAuth: true,
    });
    await this.tokenStorage.setTokens(res.data.tokens);
    return res.data;
  }

  async login(dto: LoginDto) {
    const res = await this.request<{ user: unknown; tokens: AuthTokens }>('/auth/login', {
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

  // --- Users, Profile, Settings, Devices ---
  getMe() {
    return this.request<unknown>('/users/me');
  }

  updateProfile(dto: UpdateProfileDto) {
    return this.request<unknown>('/profiles/me', {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  updateSettings(dto: UpdateSettingsDto) {
    return this.request<unknown>('/settings', {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  registerDevice(dto: DeviceInput) {
    return this.request<{ id: string }>('/users/me/devices', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  // --- Skills & Goals ---
  getSkillCatalog(q?: string) {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    return this.request<unknown[]>(`/skills/catalog${qs}`);
  }

  listUserSkills() {
    return this.request<unknown[]>('/skills');
  }

  createUserSkill(dto: CreateUserSkillDto) {
    return this.request<unknown>('/skills', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  updateUserSkill(id: string, dto: UpdateUserSkillDto) {
    return this.request<unknown>(`/skills/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  listGoals() {
    return this.request<unknown[]>('/goals/progress');
  }

  createGoal(dto: CreateGoalDto) {
    return this.request<unknown>('/goals', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  updateGoal(id: string, dto: UpdateGoalDto) {
    return this.request<unknown>(`/goals/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  // --- Focus Sessions ---
  getActiveSession() {
    return this.request<unknown | null>('/focus-sessions/active');
  }

  startSession(dto: StartFocusSessionDto) {
    return this.request<unknown>('/focus-sessions/start', {
      method: 'POST',
      body: JSON.stringify(dto),
      idempotencyKey: dto.idempotencyKey,
    });
  }

  pauseSession(id: string, dto: SessionTransitionDto = {}) {
    return this.request<unknown>(`/focus-sessions/${id}/pause`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  resumeSession(id: string, dto: SessionTransitionDto = {}) {
    return this.request<unknown>(`/focus-sessions/${id}/resume`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  startBreak(id: string, dto: SessionTransitionDto = {}) {
    return this.request<unknown>(`/focus-sessions/${id}/break/start`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  endBreak(id: string, dto: SessionTransitionDto = {}) {
    return this.request<unknown>(`/focus-sessions/${id}/break/end`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  completeSession(id: string, dto: CompleteFocusSessionDto = {}) {
    return this.request<unknown>(`/focus-sessions/${id}/complete`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  discardSession(id: string, dto: SessionTransitionDto = {}) {
    return this.request<unknown>(`/focus-sessions/${id}/discard`, {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  createManualSession(dto: CreateManualSessionDto) {
    return this.request<unknown>('/focus-sessions/manual', {
      method: 'POST',
      body: JSON.stringify(dto),
      idempotencyKey: dto.idempotencyKey,
    });
  }

  // --- Journal, Analytics, Streaks, Sync ---
  listJournals() {
    return this.request<unknown[]>('/journal');
  }

  createJournal(dto: CreateJournalDto) {
    return this.request<unknown>('/journal', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  updateJournal(id: string, dto: UpdateJournalDto) {
    return this.request<unknown>(`/journal/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(dto),
    });
  }

  getAnalyticsOverview() {
    return this.request<unknown>('/analytics/overview');
  }

  getStreaks() {
    return this.request<unknown>('/streaks');
  }

  pushSync(dto: SyncPushDto) {
    return this.request<{ receipts: unknown[] }>('/sync/push', {
      method: 'POST',
      body: JSON.stringify(dto),
    });
  }

  pullSync(query: SyncPullQuery = {}) {
    const params = new URLSearchParams();
    if (query.deviceId) params.set('deviceId', query.deviceId);
    if (query.cursor) params.set('cursor', query.cursor);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request<unknown>(`/sync/pull${qs}`);
  }
}
