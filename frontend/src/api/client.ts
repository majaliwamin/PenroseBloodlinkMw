const API_BASE = import.meta.env.VITE_API_BASE || '';

export function getToken(): string | null {
  return localStorage.getItem('bl_token');
}
export function setToken(token: string) {
  localStorage.setItem('bl_token', token);
}
export function clearToken() {
  localStorage.removeItem('bl_token');
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try { const j = await res.json(); msg = j.detail || msg; } catch {}
    throw new Error(msg);
  }
  return res.json();
}

export type User = { id:number; username:string; full_name:string; role:string; hospital:string; is_active:boolean };
export type DashboardSummary = any;

export const authApi = {
  login: (username: string, password: string) => api<{access_token:string; user:User}>('/api/auth/login', {method:'POST', body: JSON.stringify({username,password})}),
  me: () => api<User>('/api/auth/me'),
};
