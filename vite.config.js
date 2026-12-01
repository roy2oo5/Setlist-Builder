import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

// The lazily loaded screen behind each opening URL (see src/App.jsx).
const ROUTE_ENTRIES = {
  stage: 'src/pages/StageView.jsx',
  login: 'src/admin/LoginPage.jsx',
  workspace: 'src/admin/Workspace.jsx',
  adminStage: 'src/admin/ViewSongPage.jsx',
};

// Picks the route for a pathname; kept in sync with the routes in App.jsx.
const ROUTE_PICKER = `function (p) {
    if (/^\\/stage(\\/|$)/.test(p)) return 'stage';
    if (/^\\/admin\\/stage(\\/|$)/.test(p)) return 'adminStage';
    if (/^\\/admin\\/(?!login)/.test(p)) return 'workspace';
    return 'login';
  }`;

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
 * - the service worker learns every file in the build, so Stage View works
 *   offline even when some of its chunks were never loaded while online.
 */
function routeChunks() {
  let outDir = '';
  let publicDir = '';
  let assets = [];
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
        const routes = {};
        for (const [route, source] of Object.entries(ROUTE_ENTRIES)) {
          const chunk = chunks.find((item) => item.facadeModuleId?.replace(/\\/g, '/').endsWith(source));
          if (!chunk) throw new Error(`No chunk was built for ${source}`);
          const files = [...chunkClosure(chunk, chunksByFile)].filter((file) => !alreadyLoaded.has(file));
          const css = files.flatMap((file) => [...(chunksByFile.get(file).viteMetadata?.importedCss || [])]);
          routes[route] = [...new Set([...css, ...files])].map((file) => `/${file}`);
        }
        const script = `(function () {
  var routes = ${JSON.stringify(routes)};
  var pick = ${ROUTE_PICKER};
  (routes[pick(location.pathname)] || []).forEach(function (href) {
    var link = document.createElement('link');
    link.rel = /\\.css$/.test(href) ? 'stylesheet' : 'modulepreload';
    // Match the entry script's crossorigin so the import reuses this fetch.
    link.crossOrigin = '';
    link.href = href;
    document.head.appendChild(link);
  });
})();`;
        return { html, tags: [{ tag: 'script', children: script, injectTo: 'head' }] };
      },
    },
    writeBundle(_, bundle) {
      assets = Object.keys(bundle).filter((file) => file.startsWith('assets/')).map((file) => `/${file}`).sort();
    },
    closeBundle() {
      const target = path.join(outDir, 'service-worker.js');
      const source = fs.existsSync(target) ? target : path.join(publicDir, 'service-worker.js');
      const worker = fs.readFileSync(source, 'utf8');
      if (!worker.includes(SW_PLACEHOLDER)) throw new Error('service-worker.js has no BUILD_ASSETS placeholder');
      fs.writeFileSync(target, worker.replace(SW_PLACEHOLDER, `const BUILD_ASSETS = ${JSON.stringify(assets)};`));
    },
  };
}

export default defineConfig({
  plugins: [routeChunks()],
});
