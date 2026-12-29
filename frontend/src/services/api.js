import axios from "axios";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
  timeout: 25000,
});

export const TOKEN_KEYS = {
  ACCESS: "sqhb_access",
  REFRESH: "sqhb_refresh",
  USER: "sqhb_user",
};

export const WS_URL =
  import.meta.env.VITE_WS_BASE_URL ||
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/ws/queue/`;

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEYS.ACCESS);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const getErrorMsg = (err, fallback = "Something went wrong.") => {
  const d = err?.response?.data;
  if (d?.detail) return d.detail;
  if (d?.message) return d.message;
  if (d && typeof d === "object") {
    const key = Object.keys(d)[0];
    if (key) {
      const val = d[key];
      return `${key}: ${Array.isArray(val) ? val[0] : val}`;
    }
  }
  return err?.message || fallback;
};

export default api;
