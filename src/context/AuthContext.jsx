import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { authApi, clearAuthToken, getAuthToken, setAuthToken } from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadUser = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await authApi.me();
      setUser(res.data.user);
    } catch {
      clearAuthToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const login = async (username, password) => {
    const res = await authApi.login({ username, password });
    setAuthToken(res.data.token);
    setUser(res.data.user);
    return res;
  };

  // The server signs every other device out, and gives this one a new token.
  const changePassword = async (passwords) => {
    const res = await authApi.changePassword(passwords);
    setAuthToken(res.data.token);
    setUser(res.data.user);
    return res;
  };

  const logout = () => {
    clearAuthToken();
    setUser(null);
  };

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      login,
      logout,
      changePassword,
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}

/**
 * Whether to show the controls that change something. This only decides what is on
 * screen: the server refuses a viewer's changes whatever the app shows.
 */
export function useCanEdit() {
  return useContext(AuthContext)?.user?.role !== "viewer";
}
