import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import api, { TOKEN_KEYS } from "../services/api";

const AuthContext = createContext(null);

export const getRoleHome = (role) => {
  switch (role) {
    case "SUPER_ADMIN":
      return "/super-admin/dashboard";
    case "HOSPITAL_ADMIN":
      return "/hospital-admin/dashboard";
    case "BANK_ADMIN":
      return "/bank-admin/dashboard";
    case "STAFF":
      return "/staff/dashboard";
    default:
      return "/customer/dashboard";
  }
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(TOKEN_KEYS.USER) || "null");
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEYS.ACCESS)) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get("/auth/me/");
      setUser(data);
      localStorage.setItem(TOKEN_KEYS.USER, JSON.stringify(data));
    } catch {
      localStorage.removeItem(TOKEN_KEYS.ACCESS);
      localStorage.removeItem(TOKEN_KEYS.REFRESH);
      localStorage.removeItem(TOKEN_KEYS.USER);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const _saveSession = (data) => {
    localStorage.setItem(TOKEN_KEYS.ACCESS, data.access);
    localStorage.setItem(TOKEN_KEYS.REFRESH, data.refresh);
    localStorage.setItem(TOKEN_KEYS.USER, JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const login = async (email, password, endpoint = "/auth/login/") => {
    const { data } = await api.post(endpoint, { email, password });
    return _saveSession(data);
  };

  const logout = async () => {
    try {
      const refresh = localStorage.getItem(TOKEN_KEYS.REFRESH);
      if (refresh) await api.post("/auth/logout/", { refresh });
    } catch {
      // ignore
    } finally {
      localStorage.removeItem(TOKEN_KEYS.ACCESS);
      localStorage.removeItem(TOKEN_KEYS.REFRESH);
      localStorage.removeItem(TOKEN_KEYS.USER);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, isAuthenticated: !!user, login, logout, reloadUser: loadMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
