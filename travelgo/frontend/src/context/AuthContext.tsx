import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { User, UserRole } from '../types';
import { AuthService, pendingOtp, type PendingOtp } from '../services/authService';
import { AgentService } from '../services/agentService';
import { agentSessions } from '../utils/agentSessionLifecycle';
import { clearChat } from '../utils/assistantChatStore';
import { api } from '../services/api';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User | PendingOtp>;
  verifyLogin: (challengeId: string, code: string) => Promise<User>;
  register: (input: { fullName: string; email: string; password: string; phone?: string }) => Promise<User | PendingOtp>;
  logout: () => void;
  updateCurrentUser: (nextUser: User) => void;
  sessionGeneration: number;
  hasRole: (...roles: UserRole[]) => boolean;
  isAdmin: boolean;
  isPartner: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function normalizeUser(user: User): User {
  if (Array.isArray(user.roles)) return user;
  const roleMap = { admin: 'SUPER_ADMIN', partner: 'PARTNER', user: 'CUSTOMER' } as const;
  return { ...user, roles: [roleMap[user.role || 'user']] };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const sessionVersion = useRef(0);
  const [sessionGeneration, setSessionGeneration] = useState(0);
  const tokenRef = useRef(localStorage.getItem('travelgo_token'));
  const ownerRef = useRef<string>();
  const bumpSession = () => { sessionVersion.current++; setSessionGeneration(sessionVersion.current); };
  const endAgentContext = () => {
    const token = tokenRef.current;
    // Erasure uses captured credentials and never blocks clearing local auth.
    void agentSessions.authExit(token, ownerRef.current, signal => AgentService.forSession(token || undefined).revokeAll(signal));
    // Phiên trò chuyện của trợ lý được giữ khi tải lại trang, nên đăng xuất phải xóa nó trên máy chủ.
    if (token) void api.delete('/agent/core/sessions', { headers: { Authorization: `Bearer ${token}` }, timeout: 5000 }).catch(() => undefined);
  };

  const clearSession = () => {
    agentSessions.fence(tokenRef.current);
    bumpSession();
    tokenRef.current = null; ownerRef.current = undefined;
    setUser(null);
    localStorage.removeItem('travelgo_user');
    localStorage.removeItem('travelgo_token');
    clearChat();
    setLoading(false);
  };

  useEffect(() => {
    const token = localStorage.getItem('travelgo_token');
    const version = sessionVersion.current;
    let active = true;
    const isCurrent = () => active && version === sessionVersion.current && localStorage.getItem('travelgo_token') === token;
    if (!token) {
      localStorage.removeItem('travelgo_user');
      setLoading(false);
      return;
    }
    AuthService.me()
      .then((currentUser) => {
        if (!isCurrent()) return;
        const normalized = normalizeUser(currentUser);
        ownerRef.current = normalized.id;
        setUser(normalized);
        localStorage.setItem('travelgo_user', JSON.stringify(normalized));
      })
      .catch(() => {
        if (isCurrent()) clearSession();
      })
      .finally(() => { if (isCurrent()) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    window.addEventListener('travelgo:unauthorized', clearSession);
    return () => window.removeEventListener('travelgo:unauthorized', clearSession);
  }, []);

  const persistSession = (result: { user: User; token: string }, version: number) => {
    // A completed logout/401/new login supersedes any outstanding auth response.
    if (version !== sessionVersion.current) throw new Error('Phiên đăng nhập đã thay đổi. Vui lòng thử lại.');
    endAgentContext();
    bumpSession();
    const normalized = normalizeUser(result.user);
    tokenRef.current = result.token; ownerRef.current = normalized.id;
    localStorage.setItem('travelgo_token', result.token);
    localStorage.setItem('travelgo_user', JSON.stringify(normalized));
    setUser(normalized);
    setLoading(false);
    return normalized;
  };

  const login = async (email: string, password: string) => {
    const version = sessionVersion.current;
    const result = await AuthService.login(email, password);
    return pendingOtp(result) ? result : persistSession(result, version);
  };
  const verifyLogin = async (challengeId: string, code: string) => {
    const version = sessionVersion.current;
    return persistSession(await AuthService.verifyLogin(challengeId, code), version);
  };
  const register = async (input: { fullName: string; email: string; password: string; phone?: string }) => {
    const version = sessionVersion.current;
    const result = await AuthService.register(input);
    return pendingOtp(result) ? result : persistSession(result, version);
  };

  const logout = () => { endAgentContext(); clearSession(); };
  const updateCurrentUser = (nextUser: User) => {
    const normalized = normalizeUser(nextUser);
    setUser(normalized);
    localStorage.setItem('travelgo_user', JSON.stringify(normalized));
  };

  const value = useMemo<AuthContextType>(() => {
    const hasRole = (...roles: UserRole[]) => !!user && roles.some((role) => user.roles.includes(role));
    return { user, loading, login, verifyLogin, register, logout, updateCurrentUser, sessionGeneration, hasRole, isAdmin: hasRole('SUPER_ADMIN'), isPartner: hasRole('PARTNER') };
  }, [user, loading, sessionGeneration]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth phải được sử dụng bên trong AuthProvider');
  return context;
};
