const API_BASE =
  import.meta.env.VITE_ADMIN_API_BASE_URL ||
  `${window.location.protocol}//${window.location.hostname}:8080`;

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
    throw new Error('Cannot connect to the backend. Check that the API is running and reachable.');
  }
  if (response.status === 401 && token) {
    clearAdminToken();
    if (window.location.pathname !== '/admin/login') {
      window.location.assign('/admin/login');
      // The page is leaving; settle never so callers do not show error alerts.
      return new Promise(() => {});
    }
  }
  if (response.status === 204) return null;
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || 'Request failed');
  return body;
}
