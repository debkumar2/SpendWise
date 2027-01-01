import {
  AUTH_ROUTE_PREFIX,
  type ApiErrorResponse,
  type AuthResponse,
} from '@spendwise/shared';
import { bytesToBase64 } from '../native/files';
import { useAuthStore } from '../state/authStore';

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  authenticated?: boolean;
  timeoutMs?: number;
}

const DEFAULT_REQUEST_TIMEOUT_MS = 65000;

let activeRefreshPromise: Promise<string | null> | null = null;

async function refreshSessionToken(): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    const store = useAuthStore.getState();
    const refreshToken = store.refreshToken;
    if (!refreshToken) {
      return null;
    }

    try {
      const response = await performFetch(
        `${store.getApiBaseUrl()}${AUTH_ROUTE_PREFIX}/refresh`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refreshToken }),
        },
        DEFAULT_REQUEST_TIMEOUT_MS,
      );
      if (!response.ok) {
        await useAuthStore.getState().clearSession();
        return null;
      }
      const data = (await response.json()) as AuthResponse;
      await useAuthStore.getState().setSession(data);
      return data.token;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

type FetchInit = Parameters<typeof fetch>[1];

interface PerformFetchInit {
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  headers: Record<string, string>;
  body?: unknown;
}

async function performFetch(
  url: string,
  init: PerformFetchInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const requestInit: FetchInit = {
    method: init.method,
    headers: init.headers,
    body: init.body as NonNullable<FetchInit>['body'],
    signal: controller.signal as unknown as NonNullable<FetchInit>['signal'],
  };

  try {
    return await fetch(url, requestInit);
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiClientError(408, 'REQUEST_TIMEOUT', 'Request timed out. Please try again.');
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to reach SpendWise server. Check your backend server and network connection.',
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    method = 'GET',
    body,
    authenticated = true,
    timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
  } = options;

  const store = useAuthStore.getState();
  const baseUrl = store.getApiBaseUrl();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authenticated && store.token) {
    headers.Authorization = `Bearer ${store.token}`;
  }

  const init: PerformFetchInit = {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };

  let response = await performFetch(`${baseUrl}${path}`, init, timeoutMs);

  if (
    response.status === 401 &&
    authenticated &&
    !path.startsWith(`${AUTH_ROUTE_PREFIX}/refresh`)
  ) {
    const refreshed = await refreshSessionToken();
    if (refreshed) {
      response = await performFetch(
        `${baseUrl}${path}`,
        {
          ...init,
          headers: { ...headers, Authorization: `Bearer ${refreshed}` },
        },
        timeoutMs,
      );
    }
  }

  const rawText = await response.text();
  let parsed: unknown = null;
  if (rawText) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && authenticated) {
      await useAuthStore.getState().clearSession();
    }
    const errorPayload = parsed as Partial<ApiErrorResponse> | null;
    const message =
      errorPayload?.error?.message ?? `Request failed with status ${response.status}`;
    const code = errorPayload?.error?.code ?? 'API_ERROR';
    throw new ApiClientError(response.status, code, message);
  }

  return parsed as T;
}

export async function apiMultipartRequest<T>(
  path: string,
  formData: FormData,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<T> {
  const store = useAuthStore.getState();
  const baseUrl = store.getApiBaseUrl();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (store.token) {
    headers.Authorization = `Bearer ${store.token}`;
  }

  let response = await performFetch(
    `${baseUrl}${path}`,
    { method: 'POST', headers, body: formData },
    timeoutMs,
  );

  if (response.status === 401) {
    const refreshed = await refreshSessionToken();
    if (refreshed) {
      response = await performFetch(
        `${baseUrl}${path}`,
        {
          method: 'POST',
          headers: { ...headers, Authorization: `Bearer ${refreshed}` },
          body: formData,
        },
        timeoutMs,
      );
    }
  }

  const rawText = await response.text();
  const parsed = rawText ? (JSON.parse(rawText) as unknown) : null;
  if (!response.ok) {
    if (response.status === 401) {
      await useAuthStore.getState().clearSession();
    }
    const errorPayload = parsed as Partial<ApiErrorResponse> | null;
    throw new ApiClientError(
      response.status,
      errorPayload?.error?.code ?? 'UPLOAD_ERROR',
      errorPayload?.error?.message ?? `Upload failed (${response.status})`,
    );
  }
  return parsed as T;
}

export async function apiBinaryBase64Download(
  path: string,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<string> {
  const store = useAuthStore.getState();
  const baseUrl = store.getApiBaseUrl();
  const headers: Record<string, string> = {};
  if (store.token) {
    headers.Authorization = `Bearer ${store.token}`;
  }

  let response = await performFetch(`${baseUrl}${path}`, { method: 'GET', headers }, timeoutMs);
  if (response.status === 401) {
    const refreshed = await refreshSessionToken();
    if (refreshed) {
      response = await performFetch(
        `${baseUrl}${path}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${refreshed}` },
        },
        timeoutMs,
      );
    }
  }

  if (!response.ok) {
    throw new ApiClientError(response.status, 'EXPORT_ERROR', `Export failed (${response.status})`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return bytesToBase64(new Uint8Array(arrayBuffer));
}
