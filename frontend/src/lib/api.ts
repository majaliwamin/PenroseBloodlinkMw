/** Thin fetch wrapper for the Penrose BloodlinkMw API. */

const TOKEN_KEY = 'blmw_token';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage may be blocked in private mode: the session stays in memory */
  }
}

export interface User {
  id: string;
  username: string;
  display_name: string;
  title: string;
  role: string;
  role_label: string;
  hospital_id: string | null;
  hospital_name: string;
  initials: string;
  active?: boolean;
  oidc_linked?: boolean;
}

export interface AuthOptions {
  auth_mode: 'local' | 'oidc' | 'public_demo' | 'development';
  oidc_login_enabled: boolean;
  oidc_configured: boolean;
}

export interface ApiOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const method = options.method ?? 'GET';
  if (method !== 'GET') {
    const csrf = document.cookie.split('; ').find((part) => part.startsWith('blmw_csrf='))?.slice('blmw_csrf='.length);
    if (csrf) headers['X-CSRF-Token'] = decodeURIComponent(csrf);
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch {
    throw new ApiError(0, 'Cannot reach the BloodlinkMw server. Check that the backend is running.');
  }
  if (res.status === 204) return undefined as T;
  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail;
    let message = `Request failed (${res.status}).`;
    let code: string | undefined;
    if (typeof detail === 'string') message = detail;
    else if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string };
      message = first?.msg ?? message;
    } else if (detail && typeof detail === 'object') {
      const d = detail as { message?: string; code?: string };
      message = d.message ?? message;
      code = d.code;
    }
    if (res.status === 401 && !path.startsWith('/auth/login')) window.dispatchEvent(new Event('blmw:unauthorized'));
    throw new ApiError(res.status, message, code);
  }
  return data as T;
}

export const apiGet = <T,>(path: string) => api<T>(path);
export const apiPost = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: 'POST', body });
export const apiPut = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body });
export const apiPatch = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body });

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Unexpected error.';
}
