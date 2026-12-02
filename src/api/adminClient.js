import { APP_NAME } from '../brand';
import { leaveGuard } from '../utils/leaveGuard';
import { toSentence } from '../utils/messages';
import { resolveApiBase } from './apiBase';

const API_BASE = resolveApiBase(import.meta.env.VITE_ADMIN_API_BASE_URL, window.location);

export function getAdminToken() {
  return localStorage.getItem('band_admin_token') || sessionStorage.getItem('band_admin_token');
}

export function getAdminUser() {
  const stored = localStorage.getItem('band_admin_user') || sessionStorage.getItem('band_admin_user');
  if (!stored) return null;
  try {
    return JSON.parse(stored);
  } catch {
    clearAdminToken();
    return null;
  }
}

export function getAdminAuthHeaders(url) {
  const targetOrigin = new URL(url, window.location.href).origin;
  const apiOrigin = new URL(API_BASE, window.location.href).origin;
  const token = targetOrigin === apiOrigin ? getAdminToken() : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function setAdminToken(token, remember, user) {
  localStorage.removeItem('band_admin_token');
  localStorage.removeItem('band_admin_user');
  sessionStorage.removeItem('band_admin_token');
  sessionStorage.removeItem('band_admin_user');
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem('band_admin_token', token);
  if (user) storage.setItem('band_admin_user', JSON.stringify(user));
}

export function clearAdminToken() {
  localStorage.removeItem('band_admin_token');
  localStorage.removeItem('band_admin_user');
  sessionStorage.removeItem('band_admin_token');
  sessionStorage.removeItem('band_admin_user');
}

export async function adminRequest(path, options = {}) {
  const token = getAdminToken();
  const headers = new Headers(options.headers || {});
  // Only requests with a body need a JSON content type. Sending it on GETs
  // forces a CORS preflight, doubling the round trips for every page load.
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new Error(`Could not reach ${APP_NAME}. Check your internet connection and try again.`);
  }
  if (response.status === 401 && token) {
    clearAdminToken();
    if (window.location.pathname !== '/admin/login') {
      // Redirecting now would throw away unsaved work (or, if the person
      // cancels the leave prompt, strand a request that never settles).
      if (leaveGuard.hasUnsavedChanges()) {
        throw new Error('Your session expired. Sign in again in a new tab with "Keep me signed in" ticked, then try again here.');
      }
      window.location.assign('/admin/login');
      // The page is leaving; settle never so callers do not show error alerts.
      return new Promise(() => {});
    }
  }
  if (response.status === 204) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const serverMessage = typeof body.error === 'string' ? toSentence(body.error) : '';
    throw new Error(serverMessage || 'Something went wrong on the server. Try again in a moment.');
  }
  return body;
}
