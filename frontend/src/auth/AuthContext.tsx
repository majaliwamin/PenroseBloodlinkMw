import React, { createContext, useContext, useEffect, useState } from 'react';
import { authApi, clearToken, getToken, setToken, User } from '../api/client';

type AuthState = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
};

const Ctx = createContext<AuthState>(null as any);

export function AuthProvider({children}:{children:React.ReactNode}) {
  const [user, setUser] = useState<User|null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const t = getToken();
    if (!t) { setLoading(false); return; }
    authApi.me().then(setUser).catch(()=>{ clearToken(); setUser(null); }).finally(()=>setLoading(false));
  }, []);

  const login = async (username: string, password: string) => {
    const res = await authApi.login(username, password);
    setToken(res.access_token);
    setUser(res.user);
  };
  const logout = () => { clearToken(); setUser(null); };

  return <Ctx.Provider value={{user, loading, login, logout}}>{children}</Ctx.Provider>;
}
export function useAuth(){ return useContext(Ctx); }
