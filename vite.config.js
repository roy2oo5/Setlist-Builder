import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import { pickRoute } from './src/routePicker.js';

// The lazily loaded screen behind each opening URL (see src/App.jsx).
const ROUTE_ENTRIES = {
  stage: 'src/pages/StageView.jsx',
  login: 'src/admin/LoginPage.jsx',
  workspace: 'src/admin/Workspace.jsx',
  adminStage: 'src/admin/ViewSongPage.jsx',
};

// The same function App.jsx's routes are tested against (src/routePicker.js).
const ROUTE_PICKER = pickRoute.toString();

const SW_PLACEHOLDER = 'const BUILD_ASSETS = [];';

function chunkClosure(chunk, chunksByFile, seen = new Set()) {
  if (seen.has(chunk.fileName)) return seen;
  seen.add(chunk.fileName);
  for (const file of chunk.imports) chunkClosure(chunksByFile.get(file), chunksByFile, seen);
  return seen;
}

/**
 * Build-time glue for code splitting:
 * - index.html preloads the chunk (and its CSS) for the URL being opened, in
 *   parallel with the entry script, so a lazy screen costs no extra round trip.
 * - the service worker learns every file Stage View needs, so it works
 *   offline even when some of its chunks were never loaded while online.
 */
function routeChunks() {
  let outDir = '';
  let publicDir = '';
  let offlineAssets = null;
  return {
    name: 'setlist-route-chunks',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      publicDir = config.publicDir;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        const chunks = Object.values(context.bundle || {}).filter((item) => item.type === 'chunk');
        const chunksByFile = new Map(chunks.map((chunk) => [chunk.fileName, chunk]));
        const entry = chunks.find((chunk) => chunk.isEntry);
        if (!entry) return html;
        const alreadyLoaded = chunkClosure(entry, chunksByFile);
        const cssOf = (files) => files.flatMap((file) => [...(chunksByFile.get(file).viteMetadata?.importedCss || [])]);
        const routes = {};
        for (const [route, source] of Object.entries(ROUTE_ENTRIES)) {
          const chunk = chunks.find((item) => item.facadeModuleId?.replace(/\\/g, '/').endsWith(source));
          if (!chunk) throw new Error(`No chunk was built for ${source}`);
          const files = [...chunkClosure(chunk, chunksByFile)].filter((file) => !alreadyLoaded.has(file));
          routes[route] = [...new Set([...cssOf(files), ...files])].map((file) => `/${file}`);
        }
        // Offline, only Stage View matters: the entry plus the stage chunk.
        // The admin console needs the server anyway, so its files are not
        // precached on a band member's hotspot data.
        const entryFiles = [...alreadyLoaded];
        offlineAssets = [...new Set([...cssOf(entryFiles), ...entryFiles].map((file) => `/${file}`).concat(routes.stage))].sort();
        const script = `(function () {
  var routes = ${JSON.stringify(routes)};
  var pick = ${ROUTE_PICKER};
  (routes[pick(location.pathname)] || []).forEach(function (href) {
    var link = document.createElement('link');
    if (/\\.css$/.test(href)) {
      // Fetch only: Vite still adds the stylesheet and waits for it before
      // the screen renders, so there is no unstyled flash.
      link.rel = 'preload';
      link.as = 'style';
    } else {
      link.rel = 'modulepreload';
    }
    // Vite requests both scripts and stylesheets with crossorigin; matching
    // it lets the browser reuse this fetch instead of downloading twice.
    link.crossOrigin = '';
    link.href = href;
    document.head.appendChild(link);
  });
})();`;
        return { html, tags: [{ tag: 'script', children: script, injectTo: 'head' }] };
      },
    },
    closeBundle() {
      if (!offlineAssets) throw new Error('index.html was not processed, so the offline asset list is unknown');
      const target = path.join(outDir, 'service-worker.js');
      const source = fs.existsSync(target) ? target : path.join(publicDir, 'service-worker.js');
      const worker = fs.readFileSync(source, 'utf8');
      if (!worker.includes(SW_PLACEHOLDER)) throw new Error('service-worker.js has no BUILD_ASSETS placeholder');
      fs.writeFileSync(target, worker.replace(SW_PLACEHOLDER, `const BUILD_ASSETS = ${JSON.stringify(offlineAssets)};`));
    },
  };
}

export default defineConfig({
  plugins: [routeChunks()],
});
