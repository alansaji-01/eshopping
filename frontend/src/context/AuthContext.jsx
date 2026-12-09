import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('auramart_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('auramart_token'));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('auramart_token')));

  const persistSession = useCallback((nextToken, nextUser) => {
    localStorage.setItem('auramart_token', nextToken);
    localStorage.setItem('auramart_user', JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('auramart_token');
    localStorage.removeItem('auramart_user');
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    window.addEventListener('auramart:unauthorized', logout);
    return () => window.removeEventListener('auramart:unauthorized', logout);
  }, [logout]);

  useEffect(() => {
    let active = true;
    async function verifySession() {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await api.get('/auth/me');
        if (active) {
          setUser(res.data.user);
          localStorage.setItem('auramart_user', JSON.stringify(res.data.user));
        }
      } catch (error) {
        if (active && error.response?.status === 401) logout();
      } finally {
        if (active) setLoading(false);
      }
    }
    verifySession();
    return () => {
      active = false;
    };
  }, [token, logout]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    persistSession(res.data.token, res.data.user);
    return res.data.user;
  };

  const register = async (name, email, password) => {
    const res = await api.post('/auth/register', { name, email, password });
    persistSession(res.data.token, res.data.user);
    return res.data.user;
  };

  const updateProfile = async (profile) => {
    const res = await api.patch('/auth/me', profile);
    setUser(res.data.user);
    localStorage.setItem('auramart_user', JSON.stringify(res.data.user));
    return res.data.user;
  };

  return (
    <AuthContext.Provider
      value={{ user, token, loading, login, register, updateProfile, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
