import { APP_NAME } from '../brand';
import { leaveGuard } from '../utils/leaveGuard';
import { resolveApiBase } from './apiBase';
import { apiRequestError } from './requestError';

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

/** The API's origin, or "" when it is this site (the hosted app). */
export function getApiBase() {
  return API_BASE;
}

/**
 * The sign-in token, but only for an address on the API's own origin, so it
 * is never sent to another server (such as a relay on another device).
 * WebSocket addresses (ws:, wss:) count as the API's http:, https: origin.
 * @param {string} url
 * @returns {string | null}
 */
export function getAdminTokenFor(url) {
  const target = new URL(url, window.location.href);
  if (target.protocol === 'ws:') target.protocol = 'http:';
  if (target.protocol === 'wss:') target.protocol = 'https:';
  const apiOrigin = new URL(API_BASE, window.location.href).origin;
  return target.origin === apiOrigin ? getAdminToken() : null;
}

export function getAdminAuthHeaders(url) {
  const token = getAdminTokenFor(url);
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
  if (!response.ok) throw apiRequestError(response.status, body);
  return body;
}
