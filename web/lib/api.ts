function getBaseApiUrl(): string {
  if (
    process.env.NEXT_PUBLIC_API_URL &&
    process.env.NEXT_PUBLIC_API_URL !== "http://localhost:4000/api/v1"
  ) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  if (typeof window !== "undefined") {
    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isLocalhost) {
      return "/api/v1";
    }
  }
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";
}

export const API_URL = getBaseApiUrl();

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown[];

  constructor(status: number, code: string, message: string, details: unknown[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  language: string;
  avatarUrl: string | null;
  phone: string | null;
  messagePermission: "everyone" | "nobody";
  defaultModelId: string | null;
  createdAt: string;
}

export interface UpdateUserInput {
  name?: string;
  language?: "bn" | "en";
  defaultModelId?: string;
  phone?: string;
  messagePermission?: "everyone" | "nobody";
}

// The refresh token never reaches client JS — it's set as an httpOnly cookie
// by our own /api/auth/* routes (see lib/auth-cookie.ts), so this only ever
// carries the access token.
export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
}


export interface ModelInfo {
  id: string;
  label: string;
  supportsStreaming: boolean;
  avgRtf: number | null;
  params: number | null;
  license: string | null;
  isDefault: boolean;
}

export interface JobItem {
  id: string;
  status: "queued" | "processing" | "done" | "failed" | "canceled";
  modelId: string;
  strength: number;
  processingMs: number | null;
  rtf: number | null;
  error: string | null;
}

export interface AudioItem {
  id: string;
  title: string | null;
  durationSec: number | null;
  originalMime: string;
  createdAt: string;
  source: string;
  latestJob: JobItem | null;
}

export interface AudioListResult {
  items: AudioItem[];
  page: number;
  limit: number;
  total: number;
}

export interface ListAudioParams {
  page?: number;
  limit?: number;
  q?: string;
  status?: JobItem["status"];
}

async function parseErrorAndThrow(response: Response): Promise<never> {
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string; details?: unknown[] };
  } | null;
  throw new ApiError(
    response.status,
    body?.error?.code ?? "UNKNOWN",
    body?.error?.message ?? "Request failed",
    body?.error?.details ?? [],
  );
}

let tokenRefreshPromise: Promise<string> | null = null;

async function getOrRefreshToken(): Promise<string> {
  if (!tokenRefreshPromise) {
    tokenRefreshPromise = (async () => {
      try {
        const { accessToken } = await api.refresh();
        const { useAuthStore } = await import("@/stores/auth-store");
        useAuthStore.getState().setAccessToken(accessToken);
        return accessToken;
      } finally {
        tokenRefreshPromise = null;
      }
    })();
  }
  return tokenRefreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit & { accessToken?: string | null } = {},
): Promise<T> {
  const { accessToken, headers, ...rest } = options;
  let response = await fetch(`${API_URL}${path}`, {
    ...rest,
    headers: {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
  });

  // If unauthorized and we sent an access token, try refreshing transparently and retry once
  if (response.status === 401 && accessToken) {
    try {
      const newAccessToken = await getOrRefreshToken();
      response = await fetch(`${API_URL}${path}`, {
        ...rest,
        headers: {
          ...headers,
          Authorization: `Bearer ${newAccessToken}`,
        },
      });
    } catch {
      // Refresh failed, continue with original 401 response handling
    }
  }

  if (!response.ok) {
    await parseErrorAndThrow(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

const jsonHeaders = { "Content-Type": "application/json" };

// These four hit our own Next.js route handlers (web/app/api/auth/*), not the
// backend directly — the routes proxy to the backend and manage the refresh
// token as an httpOnly cookie server-side (see lib/auth-cookie.ts).
async function authRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    credentials: "include",
    headers: { ...jsonHeaders, ...options.headers },
  });
  if (!response.ok) {
    await parseErrorAndThrow(response);
  }
  return response.json() as Promise<T>;
}

export const api = {
  signup: (data: { email: string; password: string; name: string }) =>
    authRequest<AuthResponse>("/api/auth/signup", { method: "POST", body: JSON.stringify(data) }),

  login: (data: { email: string; password: string }) =>
    authRequest<AuthResponse>("/api/auth/login", { method: "POST", body: JSON.stringify(data) }),

  refresh: () => authRequest<{ accessToken: string }>("/api/auth/refresh", { method: "POST" }),

  logout: (accessToken: string) =>
    authRequest<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}` },
    }),

  me: (accessToken: string) => request<AuthUser>("/users/me", { accessToken }),

  updateMe: (accessToken: string, data: UpdateUserInput) =>
    request<AuthUser>("/users/me", { method: "PATCH", accessToken, headers: jsonHeaders, body: JSON.stringify(data) }),

  deleteMe: (accessToken: string) => request<void>("/users/me", { method: "DELETE", accessToken }),

  uploadAvatar: (accessToken: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<AuthUser>("/users/me/avatar", { method: "POST", accessToken, body: form });
  },

  avatarUrl: (userId: string) => `${API_URL}/users/${userId}/avatar`,

  models: (accessToken: string) => request<ModelInfo[]>("/models", { accessToken }),

  uploadAudio: (
    accessToken: string,
    file: File,
    opts: { modelId?: string; strength?: number; title?: string },
  ) => {
    const form = new FormData();
    form.append("file", file);
    if (opts.modelId) form.append("modelId", opts.modelId);
    if (opts.strength !== undefined) form.append("strength", String(opts.strength));
    if (opts.title) form.append("title", opts.title);
    return request<{ audio: AudioItem; job: JobItem }>("/audio", {
      method: "POST",
      accessToken,
      body: form,
    });
  },

  getJob: (accessToken: string, id: string) => request<JobItem>(`/jobs/${id}`, { accessToken }),

  listAudio: (accessToken: string, params: ListAudioParams = {}) => {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.q) query.set("q", params.q);
    if (params.status) query.set("status", params.status);
    const qs = query.toString();
    return request<AudioListResult>(`/audio${qs ? `?${qs}` : ""}`, { accessToken });
  },

  getAudio: (accessToken: string, id: string) => request<AudioItem>(`/audio/${id}`, { accessToken }),

  deleteAudio: (accessToken: string, id: string) =>
    request<void>(`/audio/${id}`, { method: "DELETE", accessToken }),

  fetchAudioBlob: async (accessToken: string, url: string): Promise<Blob | null> => {
    const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
    if (!response.ok) return null;
    return response.blob();
  },

  originalUrl: (id: string) => `${API_URL}/audio/${id}/original`,
  enhancedUrl: (id: string, format: "wav" | "mp3" = "wav") => `${API_URL}/audio/${id}/enhanced?format=${format}`,

  // Phase 6: Transcription, Summary, Quality
  transcribeAudio: (
    accessToken: string,
    id: string,
    opts?: { language?: string; useEnhanced?: boolean },
  ) =>
    request<{ jobId: string; message: string }>(`/audio/${id}/transcribe`, {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify(opts ?? {}),
    }),

  getTranscript: (accessToken: string, id: string) =>
    request<TranscriptResponse>(`/audio/${id}/transcript`, { accessToken }),

  summarizeTranscript: (accessToken: string, id: string) =>
    request<{ summary: string }>(`/audio/${id}/summarize`, {
      method: "POST",
      accessToken,
    }),

  getQuality: (accessToken: string, id: string) =>
    request<QualityReportResponse>(`/audio/${id}/quality`, { accessToken }),

  // Phase 6: Chat & Assistant
  getConversations: (accessToken: string, filter?: "assistant" | "human") => {
    const qs = filter ? `?filter=${encodeURIComponent(filter)}` : "";
    return request<ConversationItem[]>(`/conversations${qs}`, { accessToken });
  },

  deleteConversation: (accessToken: string, conversationId: string) =>
    request<{ success: boolean }>(`/conversations/${conversationId}`, {
      method: "DELETE",
      accessToken,
    }),

  renameConversation: (accessToken: string, conversationId: string, title: string) =>
    request<ConversationItem>(`/conversations/${conversationId}`, {
      method: "PATCH",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify({ title }),
    }),

  suggestTitle: (accessToken: string, conversationId: string) =>
    request<{ title: string }>(`/conversations/${conversationId}/suggest-title`, {
      method: "POST",
      accessToken,
    }),

  createConversation: (
    accessToken: string,
    data: { type: "direct" | "group" | "assistant"; title?: string; memberIds: string[] },
  ) =>
    request<ConversationItem>("/conversations", {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify(data),
    }),

  getMessages: (accessToken: string, conversationId: string, before?: string, limit = 30) => {
    const qs = new URLSearchParams();
    if (before) qs.set("before", before);
    if (limit) qs.set("limit", String(limit));
    return request<MessageItem[]>(`/conversations/${conversationId}/messages?${qs.toString()}`, {
      accessToken,
    });
  },

  sendMessage: (
    accessToken: string,
    conversationId: string,
    data: { type: "text" | "voice"; body?: string; audioId?: string; autoClean?: boolean },
  ) =>
    request<MessageItem>(`/conversations/${conversationId}/messages`, {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify(data),
    }),

  markRead: (accessToken: string, conversationId: string, messageId?: string) =>
    request<{ success: boolean }>(`/conversations/${conversationId}/read`, {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify({ messageId }),
    }),

  searchUsers: (accessToken: string, query: string) =>
    request<UserSearchResult[]>(`/users/search?q=${encodeURIComponent(query)}`, {
      accessToken,
    }),

  sendConnectionRequest: (accessToken: string, receiverId: string) =>
    request<{ id: string; status: string }>("/connections/request", {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify({ receiverId }),
    }),

  getConnectionRequests: (accessToken: string) =>
    request<ConnectionRequestsResponse>("/connections/requests", { accessToken }),

  acceptConnectionRequest: (accessToken: string, id: string) =>
    request<{ id: string; status: string }>(`/connections/requests/${id}/accept`, {
      method: "POST",
      accessToken,
    }),

  rejectConnectionRequest: (accessToken: string, id: string) =>
    request<{ success: boolean }>(`/connections/requests/${id}/reject`, {
      method: "POST",
      accessToken,
    }),

  cancelConnectionRequest: (accessToken: string, id: string) =>
    request<{ success: boolean }>(`/connections/requests/${id}`, {
      method: "DELETE",
      accessToken,
    }),

  getFriends: (accessToken: string) =>
    request<FriendItem[]>("/connections", { accessToken }),

  removeFriend: (accessToken: string, friendId: string) =>
    request<{ success: boolean }>(`/connections/${friendId}`, {
      method: "DELETE",
      accessToken,
    }),

  optimizeMessage: (accessToken: string, text: string) =>
    request<{ text: string }>("/chat/ai/optimize-message", {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify({ text }),
    }),

  translateMessage: (accessToken: string, text: string) =>
    request<{ text: string }>("/chat/ai/translate-message", {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify({ text }),
    }),

  assistantChat: (
    accessToken: string,
    data: { conversationId?: string; message: string; audioIds?: string[] },
  ) =>
    request<{ conversationId: string; reply: string; messageId: string }>("/assistant/chat", {
      method: "POST",
      accessToken,
      headers: jsonHeaders,
      body: JSON.stringify(data),
    }),

  assistantChatStream: async function* (
    accessToken: string,
    data: { conversationId?: string; message: string; audioIds?: string[] },
    signal?: AbortSignal,
  ): AsyncGenerator<
    {
      token?: string;
      done?: boolean;
      conversationId?: string;
      messageId?: string;
      reply?: string;
      error?: string;
    },
    void,
    void
  > {
    let token = accessToken;
    let response = await fetch(`${API_URL}/assistant/chat/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
      signal,
    });

    if (response.status === 401 && token) {
      try {
        const newAccessToken = await getOrRefreshToken();
        token = newAccessToken;
        response = await fetch(`${API_URL}/assistant/chat/stream`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(data),
          signal,
        });
      } catch {
        // Continue to regular error handling
      }
    }

    if (!response.ok) {
      const text = await response.text();
      let msg = `HTTP ${response.status}`;
      try {
        const parsed = JSON.parse(text);
        if (parsed.message) msg = parsed.message;
      } catch {
        // use default HTTP error
      }
      throw new Error(msg);
    }

    if (!response.body) {
      throw new Error("No response body for streaming");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith("data:")) continue;
          const jsonStr = trimmed.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr);
            yield parsed;
          } catch {
            // ignore malformed chunk
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  },
};

export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export interface TranscriptResponse {
  language: string;
  text: string;
  segments: TranscriptSegment[];
  summary: string | null;
  translation: Record<string, string> | null;
  usedEnhanced: boolean;
  createdAt: string;
}

export interface QualityReportResponse {
  before: {
    dnsmos: { sig: number; bak: number; ovr: number };
    snrDb: number;
  };
  after: {
    dnsmos: { sig: number; bak: number; ovr: number };
    snrDb: number;
  } | null;
  noiseType: string;
}

export type ConnectionStatus = "none" | "pending_sent" | "pending_received" | "connected";

export interface UserSearchResult {
  id: string;
  name: string;
  email: string;
  avatarKey: string | null;
  avatarUrl?: string | null;
  isAi: boolean;
  canMessage: boolean;
  connectionStatus?: ConnectionStatus;
  connectionRequestId?: string | null;
}

export interface ConnectionRequestItem {
  id: string;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl: string | null;
    isAi?: boolean;
  };
}

export interface ConnectionRequestsResponse {
  incoming: ConnectionRequestItem[];
  outgoing: ConnectionRequestItem[];
}

export interface FriendItem {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  isAi: boolean;
  connectedAt: string;
  conversationId: string | null;
}

export interface ConversationItem {
  id: string;
  type: "direct" | "group" | "assistant";
  title: string | null;
  createdAt: string;
  members: UserSearchResult[];
  lastMessage: {
    id: string;
    body: string | null;
    type: "text" | "voice";
    status: string;
    createdAt: string;
    sender: { id: string; name: string; isAi: boolean };
  } | null;
  unreadCount: number;
}

export interface MessageItem {
  id: string;
  conversationId: string;
  sender: { id: string; name: string; email: string; isAi: boolean };
  type: "text" | "voice";
  body: string | null;
  audio: {
    id: string;
    title: string | null;
    durationSec: number | null;
    originalMime: string;
    enhancedWavKey: string | null;
    enhancedMp3Key: string | null;
  } | null;
  status: string;
  createdAt: string;
}

