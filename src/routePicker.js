/**
 * Which screen's code chunk the opening URL needs. Inlined into index.html by
 * vite.config.js to preload that chunk, so it must stay self-contained (no
 * imports, no outside names). Mirrors the routes in App.jsx, which match
 * paths case-insensitively and allow a trailing slash.
 * @param {string} pathname
 * @returns {'stage' | 'adminStage' | 'workspace' | 'login'}
 */
export function pickRoute(pathname) {
  var path = String(pathname || '').toLowerCase();
  if (/^\/stage\/?$/.test(path)) return 'stage';
  // Only the player is its own screen; the setlist picker at /admin/stage is
  // a workspace page.
  if (/^\/admin\/stage\/[^/]+\/?$/.test(path)) return 'adminStage';
  if (/^\/admin\/login\/?$/.test(path)) return 'login';
  if (/^\/admin(\/|$)/.test(path)) return 'workspace';
  return 'login';
}
