// The files that make Bandbook installable: the two web app manifests (the
// console and Stage View), their icons, and the tags index.html links them by.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = path.join(ROOT, 'public');

const publicFile = (href) => path.join(PUBLIC, href.replace(/^\//, ''));
const readManifest = (file) => JSON.parse(fs.readFileSync(publicFile(file), 'utf8'));

/** A PNG's real size, from its IHDR chunk, as a manifest writes it ("192x192"). */
function pngSize(file) {
  const bytes = fs.readFileSync(file);
  expect(bytes.subarray(1, 4).toString('ascii'), `${file} is not a PNG`).toBe('PNG');
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

const consoleManifest = readManifest('/manifest.json');
const stageManifest = readManifest('/stage-manifest.json');

describe.each([
  ['console', consoleManifest],
  ['Stage View', stageManifest],
])('%s manifest', (_, manifest) => {
  it('has what browsers need to install it', () => {
    expect(manifest.name).toMatch(/^Bandbook\b/);
    // Home screens cut labels off at about 12 characters.
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
    expect(manifest.display).toBe('standalone');
    expect(manifest.scope).toBe('/');
    expect(manifest.id).toBe(manifest.start_url);
    expect(manifest.theme_color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(manifest.background_color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('lists only icons that exist, at the sizes it claims', () => {
    for (const icon of manifest.icons) {
      expect(fs.existsSync(publicFile(icon.src)), `${icon.src} is missing`).toBe(true);
      expect(icon.type).toBe('image/png');
      expect(pngSize(publicFile(icon.src)), icon.src).toBe(icon.sizes);
    }
  });

  it('has 192 and 512 icons, and a separate maskable icon for Android', () => {
    const anySizes = manifest.icons.filter((icon) => (icon.purpose || 'any') === 'any').map((icon) => icon.sizes);
    expect(anySizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    // "any maskable" on one icon makes desktops show the padded maskable art.
    expect(manifest.icons.some((icon) => icon.purpose === 'maskable' && icon.sizes === '512x512')).toBe(true);
    expect(manifest.icons.every((icon) => !/\s/.test(icon.purpose || ''))).toBe(true);
  });
});

describe('console and Stage View', () => {
  it('install as two apps that open where each audience works', () => {
    expect(consoleManifest.start_url).toBe('/admin');
    expect(stageManifest.start_url).toBe('/stage');
    expect(consoleManifest.id).not.toBe(stageManifest.id);
  });

  it('have different icons, so a leader with both can tell them apart', () => {
    const iconsOf = (manifest) => new Set(manifest.icons.map((icon) => icon.src));
    const shared = [...iconsOf(consoleManifest)].filter((src) => iconsOf(stageManifest).has(src));
    expect(shared).toEqual([]);
  });
});

describe('index.html', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const linkTags = [...html.matchAll(/<link\b[^>]*>/g)].map((match) => match[0]);
  const hrefsFor = (rel) => linkTags
    .filter((tag) => tag.includes(`rel="${rel}"`))
    .map((tag) => tag.match(/href="([^"]+)"/)[1]);

  it('names the app Bandbook', () => {
    expect(html).toMatch(/<title>Bandbook<\/title>/);
    expect(html).toMatch(/<meta name="apple-mobile-web-app-title" content="Bandbook"/);
  });

  it('links the console manifest once', () => {
    expect(hrefsFor('manifest')).toEqual(['/manifest.json']);
  });

  it('links an ICO for old browsers and an SVG favicon for the rest', () => {
    expect(hrefsFor('icon')).toEqual(['/favicon.ico', '/favicon.svg']);
    // Without sizes, Chrome prefers the ICO over the sharper SVG.
    expect(linkTags.find((tag) => tag.includes('/favicon.ico'))).toMatch(/sizes="32x32"/);
    expect(linkTags.find((tag) => tag.includes('/favicon.svg'))).toMatch(/type="image\/svg\+xml"/);
    for (const href of hrefsFor('icon')) expect(fs.existsSync(publicFile(href)), `${href} is missing`).toBe(true);
  });

  it('links a 180px Apple touch icon', () => {
    const [href] = hrefsFor('apple-touch-icon');
    expect(pngSize(publicFile(href))).toBe('180x180');
  });
});
