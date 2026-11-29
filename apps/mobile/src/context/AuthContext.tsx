import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { setAuthToken, setOnUnauthorized } from '../services/apiClient';
import { loginWithCredentials } from '../services/authApi';
import { StoredUser, tokenStorage } from '../services/tokenStorage';

interface AuthContextValue {
  user: StoredUser | null;
  token: string | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<StoredUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(async () => {
    setAuthToken(null);
    setToken(null);
    setUser(null);
    await tokenStorage.clearAll();
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      void logout();
    });
    return () => {
      setOnUnauthorized(null);
    };
  }, [logout]);

  useEffect(() => {
    let mounted = true;
    async function restoreSession() {
      try {
        const [storedToken, storedUser] = await Promise.all([
          tokenStorage.getToken(),
          tokenStorage.getUser(),
        ]);
        if (!mounted) return;
        if (storedToken) {
          setAuthToken(storedToken);
          setToken(storedToken);
          setUser(storedUser);
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    }
    void restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const result = await loginWithCredentials(email, password);
    setAuthToken(result.accessToken);
    setToken(result.accessToken);
    setUser(result.user);
    await Promise.all([
      tokenStorage.setToken(result.accessToken),
      tokenStorage.setUser(result.user),
    ]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isAuthenticated: Boolean(token),
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
