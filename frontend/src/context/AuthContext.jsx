import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import api, { TOKEN_KEYS } from "../services/api";

const AuthContext = createContext(null);

export const VALID_ROLES = new Set([
  "SUPER_ADMIN",
  "HOSPITAL_ADMIN",
  "BANK_ADMIN",
  "STAFF",
  "CUSTOMER",
]);

export const normalizeRole = (role) => {
  const upper = typeof role === "string" ? role.trim().toUpperCase() : "";
  return VALID_ROLES.has(upper) ? upper : "CUSTOMER";
};

export const getRoleHome = (role) => {
  switch (normalizeRole(role)) {
    case "SUPER_ADMIN":
      return "/super-admin/dashboard";
    case "HOSPITAL_ADMIN":
      return "/hospital-admin/dashboard";
    case "BANK_ADMIN":
      return "/bank-admin/dashboard";
    case "STAFF":
      return "/staff/dashboard";
    case "CUSTOMER":
    default:
      return "/customer/dashboard";
  }
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const raw = localStorage.getItem(TOKEN_KEYS.USER);
      if (!raw || raw === "undefined" || raw === "null") return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && parsed.role ? parsed : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    localStorage.removeItem(TOKEN_KEYS.ACCESS);
    localStorage.removeItem(TOKEN_KEYS.REFRESH);
    localStorage.removeItem(TOKEN_KEYS.USER);
    setUser(null);
  }, []);

  const loadMe = useCallback(async () => {
    if (!localStorage.getItem(TOKEN_KEYS.ACCESS)) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const { data } = await api.get("/auth/me/");
      if (!data || typeof data !== "object" || !data.email) {
        clearSession();
        return;
      }
      const normalized = { ...data, role: normalizeRole(data.role) };
      setUser(normalized);
      localStorage.setItem(TOKEN_KEYS.USER, JSON.stringify(normalized));
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const _saveSession = async (data) => {
    if (!data || typeof data !== "object" || !data.access) {
      throw new Error("Invalid login response from server. Please verify the API URL and try again.");
    }
    localStorage.setItem(TOKEN_KEYS.ACCESS, data.access);
    if (data.refresh) {
      localStorage.setItem(TOKEN_KEYS.REFRESH, data.refresh);
    }

    let userObj = data.user && typeof data.user === "object" ? data.user : null;
    // Fallback: if login endpoint returned tokens without embedded user, fetch /auth/me/
    if (!userObj) {
      const meRes = await api.get("/auth/me/", {
        headers: { Authorization: `Bearer ${data.access}` },
      });
      userObj = meRes?.data && typeof meRes.data === "object" ? meRes.data : null;
    }

    if (!userObj || !userObj.email) {
      clearSession();
      throw new Error("Could not load user profile after login. Please try again.");
    }

    const normalizedUser = { ...userObj, role: normalizeRole(userObj.role) };
    localStorage.setItem(TOKEN_KEYS.USER, JSON.stringify(normalizedUser));
    setUser(normalizedUser);
    return normalizedUser;
  };

  const login = async (email, password, endpoint = "/auth/login/") => {
    const { data } = await api.post(endpoint, { email, password });
    return await _saveSession(data);
  };

  const logout = async () => {
    try {
      const refresh = localStorage.getItem(TOKEN_KEYS.REFRESH);
      if (refresh) await api.post("/auth/logout/", { refresh });
    } catch {
      // ignore
    } finally {
      clearSession();
    }
  };

  return (
    <AuthContext.Provider value={{ user, loading, isAuthenticated: !!user, login, logout, reloadUser: loadMe }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
