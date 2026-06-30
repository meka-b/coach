import axios from "axios";

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("ek_token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

export function saveAuth(token, user) {
  localStorage.setItem("ek_token", token);
  localStorage.setItem("ek_user", JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem("ek_token");
  localStorage.removeItem("ek_user");
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem("ek_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
