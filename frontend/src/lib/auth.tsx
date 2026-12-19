import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiGet, apiPost, setToken, type AuthOptions, type User } from './api';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  publicDemo: boolean;
  developmentMode: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [publicDemo, setPublicDemo] = useState(false);
  const [developmentMode, setDevelopmentMode] = useState(false);

  const logout = useCallback(() => {
    if (publicDemo || developmentMode) return;
    if (user) {
      void apiPost('/auth/logout', {}).catch((error: unknown) => {
        console.warn('Server-side logout failed; clearing this browser session locally.', error);
      });
    }
    setToken(null);
    setUser(null);
  }, [user, publicDemo, developmentMode]);

  useEffect(() => {
    let alive = true;
    apiGet<AuthOptions>('/auth/options')
      .then((options) => {
        if (alive) {
          setPublicDemo(options.auth_mode === 'public_demo');
          setDevelopmentMode(options.auth_mode === 'development');
        }
        if (options.auth_mode !== 'local') setToken(null);
        return apiGet<User>('/auth/me');
      })
      .then((u) => {
        if (alive) setUser(u);
      })
      .catch(() => {
        if (alive) {
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onUnauthorized = () => {
      setToken(null);
      setUser(null);
    };
    window.addEventListener('blmw:unauthorized', onUnauthorized);
    return () => window.removeEventListener('blmw:unauthorized', onUnauthorized);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await apiPost<{ token: string; user: User }>('/auth/login', { username, password });
    setToken(res.token);
    setUser(res.user);
  }, []);

  const value = useMemo(() => ({ user, loading, publicDemo, developmentMode, login, logout }), [user, loading, publicDemo, developmentMode, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

/** Role check helper. Admin passes every check unless the list is empty. */
export function hasRole(user: User | null, roles?: string[]): boolean {
  if (!user) return false;
  if (!roles || roles.length === 0) return true;
  return roles.includes(user.role);
}
