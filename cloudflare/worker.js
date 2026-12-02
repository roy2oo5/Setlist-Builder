// Bandbook on Cloudflare (wrangler.jsonc). The built app in dist/ is served
// as static assets without running this code: files that exist are sent as
// they are, and page loads of app URLs get index.html. This Worker runs only
// for /api requests, which it passes on to the API on Fly.io, and for other
// requests that match no file. Its only export is the handler: the Workers
// runtime treats every export of this module as an entry point.
import { CLIENT_IP_HEADER, PROXY_SECRET_HEADER } from './headers';

// Hop-specific headers that must not be copied onto the request to Fly.
const HEADERS_NOT_FORWARDED = ['host', CLIENT_IP_HEADER, PROXY_SECRET_HEADER];

function jsonError(status, message) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * Sends an /api request to the API, naming the visitor (CF-Connecting-IP,
 * which Cloudflare sets) so the API's sign-in limit counts each person, not
 * this Worker. The shared secret is how the API knows the name came from here.
 * @param {Request} request
 * @param {{ API_ORIGIN?: string, PROXY_SECRET?: string }} env
 */
async function forwardToApi(request, env) {
  if (!env.API_ORIGIN || !env.PROXY_SECRET) {
    console.error('API_ORIGIN or the PROXY_SECRET secret is not set on this Worker.');
    return jsonError(503, 'Bandbook is not set up to reach its server yet.');
  }
  const incoming = new URL(request.url);
  const target = new URL(`${incoming.pathname}${incoming.search}`, env.API_ORIGIN);
  const headers = new Headers(request.headers);
  for (const name of HEADERS_NOT_FORWARDED) headers.delete(name);
  const visitor = request.headers.get('CF-Connecting-IP');
  if (visitor) headers.set(CLIENT_IP_HEADER, visitor);
  headers.set(PROXY_SECRET_HEADER, env.PROXY_SECRET);

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  try {
    return await fetch(new Request(target, {
      method: request.method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: 'manual',
    }));
  } catch (error) {
    console.error('Could not reach the API:', error);
    return jsonError(502, 'Could not reach the Bandbook server. Try again in a moment.');
  }
}

export default {
  /**
   * @param {Request} request
   * @param {{ ASSETS: { fetch: (request: Request) => Promise<Response> }, API_ORIGIN?: string, PROXY_SECRET?: string }} env
   */
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) return forwardToApi(request, env);
    // Cloudflare's docs say requests that match no file and are not page
    // loads reach this Worker; `wrangler dev` 4.170 instead answers every
    // such request with index.html itself. Either way is safe: the service
    // worker never saves an HTML answer under a build file's name
    // (isRealAsset in public/service-worker.js). When this does run, a
    // missing build file is a 404, as the stage relay answers too.
    if (pathname.startsWith('/assets/')) return new Response('Not found', { status: 404 });
    // Other unknown paths are app URLs fetched by script, like the service
    // worker saving /stage for offline use: they get the app page.
    return env.ASSETS.fetch(request);
  },
};
