const CACHE_NAME = 'setlist-stage-shell-v2';
const SHELL_PATH = '/stage';
// On a venue hotspot with no relay the connection can hang instead of
// failing; after this long the cached app opens so the gig is not delayed.
const NAVIGATION_TIMEOUT_MS = 3000;
// The files Stage View needs (the entry and the stage chunk), written here
// by the build (vite.config.js). Screens load as separate chunks, and Stage
// View must work offline even if some were never loaded while online.
// Empty in development, where only the files the page references are kept.
const BUILD_ASSETS = [];

function assetPathsIn(html) {
  return [...new Set(html.match(/(?:src|href)="(\/assets\/[^"]+)"/g) || [])]
    .map((attribute) => attribute.slice(attribute.indexOf('"') + 1, -1));
}

// Cache the build's assets (the ones the HTML references plus every lazily
// loaded chunk), then the HTML itself, so the cache never holds new HTML that
// points at files it does not have. Caching
// is best effort: a file that fails now is cached later by the /assets
// handler when the page loads it.
async function cacheShell(response) {
  const cache = await caches.open(CACHE_NAME);
  const html = await response.clone().text();
  const assetPaths = [...new Set([...assetPathsIn(html), ...BUILD_ASSETS])];
  const results = await Promise.allSettled(assetPaths.map(async (assetPath) => {
    if (await cache.match(assetPath)) return;
    const assetResponse = await fetch(assetPath, { cache: 'no-store' });
    if (!isRealAsset(assetResponse)) throw new Error(`Unable to cache ${assetPath} for offline use.`);
    await cache.put(assetPath, assetResponse);
  }));
  await cache.put(SHELL_PATH, response);
  if (results.some((result) => result.status === 'rejected')) return;
  await pruneStaleBuilds(cache, new Set(assetPaths));
}

// Drop scripts and styles from older builds once the current build is fully
// cached. Other files (fonts, images) may be referenced from CSS rather than
// the HTML, so they are kept.
async function pruneStaleBuilds(cache, current) {
  const cachedRequests = await cache.keys();
  await Promise.all(cachedRequests
    .filter((request) => {
      const { pathname } = new URL(request.url);
      return pathname.startsWith('/assets/') && /\.(?:js|css)$/.test(pathname) && !current.has(pathname);
    })
    .map((request) => cache.delete(request)));
}

// A server that answers a missing /assets/ file with its HTML page would
// otherwise get that page cached under a script's name, breaking the app
// even offline.
function isRealAsset(response) {
  return response.ok && !(response.headers.get('content-type') || '').includes('text/html');
}

function fetchWithTimeout(request, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

/**
 * Opens a console page (any URL but /stage), as when Bandbook is launched from
 * the home screen. The console needs the server for every list it shows, so
 * this decides what an installed Bandbook does with no connection.
 *
 * Online it is the network, always: no timeout as Stage View has, because a
 * slow connection would otherwise get a saved page from an older build. Only
 * when the network fails outright does it open the saved app instead of the
 * browser's error page. Every page is the same index.html, and the copy saved
 * for Stage View is in the cache under SHELL_PATH; the app then says it could
 * not reach Bandbook. Console code chunks are cached only once a page has
 * loaded them (the /assets/ handler below), and a Stage View refresh drops
 * them (pruneStaleBuilds), so a screen not cached since says it could not be
 * downloaded instead (AppErrorBoundary).
 * @param {Request} request a navigation to a console URL
 * @returns {Promise<Response>}
 */
async function handleConsoleNavigation(request) {
  try {
    // An error page from a server that answered is passed on: the app is
    // online, and the saved copy would hide the real problem.
    return await fetch(request);
  } catch {
    return (await caches.match(SHELL_PATH)) || Response.error();
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const response = await fetch(SHELL_PATH, { cache: 'no-store' });
    if (!response.ok) throw new Error('Unable to precache the Stage View app shell.');
    await cacheShell(response);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('setlist-stage-shell-') && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname === '/ws') return;

  const isStageNavigation = request.mode === 'navigate' &&
    (url.pathname === SHELL_PATH || url.pathname === `${SHELL_PATH}/`);
  if (isStageNavigation) {
    event.respondWith((async () => {
      try {
        const response = await fetchWithTimeout(request, NAVIGATION_TIMEOUT_MS);
        if (response.ok) {
          event.waitUntil(cacheShell(response.clone()).catch(() => {}));
          return response;
        }
        // A captive portal or proxy error page is worse than the saved app.
        return (await caches.match(SHELL_PATH)) || response;
      } catch {
        return (await caches.match(SHELL_PATH)) || Response.error();
      }
    })());
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(handleConsoleNavigation(request));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith((async () => {
      // Asset names carry a content hash, so a cached copy is always right.
      // Servers answer with "Vary: Origin" and module scripts send an Origin
      // header that the precache fetch did not, so honoring Vary here made
      // offline loads miss files that were in the cache.
      const cached = await caches.match(request, { ignoreVary: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (isRealAsset(response)) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)));
      }
      return response;
    })());
  }
});
