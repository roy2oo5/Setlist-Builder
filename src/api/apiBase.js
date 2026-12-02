/**
 * Where the admin API lives, from VITE_ADMIN_API_BASE_URL:
 * - not set: this machine on port 8080. That is where the stage relay answers
 *   at a venue (it listens on 8080 and serves this app), and where the API
 *   ran in the original one-server setup.
 * - set but empty: this site itself. The Cloudflare build (.env.cloudflare)
 *   does this; its Worker passes /api requests on to the API on Fly.io.
 * - anything else: that address, e.g. http://localhost:8090 in development.
 * @param {string | undefined} configured
 * @param {{ protocol: string, hostname: string }} location
 * @returns {string} an origin with no trailing slash, or "" for this site
 */
export function resolveApiBase(configured, location) {
  if (configured === undefined || configured === null) {
    return `${location.protocol}//${location.hostname}:8080`;
  }
  return String(configured).trim().replace(/\/+$/, '');
}
