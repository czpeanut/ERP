'use client';

import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { requestContext } from '@/api/request-context';
import * as authClient from './auth-client';
import type { CurrentUser } from './types';

export type LoginInput =
  { kind: 'password'; email: string; password: string } | { kind: 'dev'; userId: string };

type AuthState =
  | { status: 'loading'; user: null }
  | { status: 'authenticated'; user: CurrentUser }
  | { status: 'unauthenticated'; user: null };

interface AuthContextValue {
  state: AuthState;
  login(input: LoginInput): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({ status: 'loading', user: null });

  useEffect(() => {
    let cancelled = false;
    authClient
      .restoreSession()
      .catch(() => null)
      .then((user) => {
        if (cancelled) return;
        setState(
          user ? { status: 'authenticated', user } : { status: 'unauthenticated', user: null },
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // 任何 API 回應 401（Session 過期、帳號停用）→ 視為登出
  useEffect(() => {
    requestContext.onUnauthenticated(() => {
      setState((prev) =>
        prev.status === 'authenticated' ? { status: 'unauthenticated', user: null } : prev,
      );
    });
    return () => requestContext.onUnauthenticated(null);
  }, []);

  const login = useCallback(
    async (input: LoginInput) => {
      const user =
        input.kind === 'password'
          ? await authClient.loginWithPassword(input.email, input.password)
          : await authClient.loginAsDevUser(input.userId);
      queryClient.clear();
      setState({ status: 'authenticated', user });
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    await authClient.logout();
    queryClient.clear();
    setState({ status: 'unauthenticated', user: null });
  }, [queryClient]);

  const value = useMemo(() => ({ state, login, logout }), [state, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth 必須在 AuthProvider 內使用');
  return ctx;
}

/** 已登入的使用者；只能在登入後的頁面（(app) 路由群組）使用。 */
export function useCurrentUser(): CurrentUser {
  const { state } = useAuth();
  if (state.status !== 'authenticated') throw new Error('useCurrentUser 只能在登入後使用');
  return state.user;
}
