/**
 * The admin console's appearance: System (follow the device), Light or Dark.
 * The choice lives in localStorage ('console_theme'; absent means System) and
 * shows as <html data-theme="dark">, which swaps the colour tokens in
 * base.css. index.html applies it before the app loads, so a dark console
 * never flashes light. Stage View and the stage player have their own Dark
 * setting and never use this one.
 */

export const THEME_STORAGE_KEY = 'console_theme';
export const THEME_CHOICES = ['system', 'light', 'dark'];
const DARK_QUERY = '(prefers-color-scheme: dark)';
// The browser bar colour: the leather spine in each theme (base.css --leather).
const BAR_COLOURS = { light: '#5a4637', dark: '#221a14' };

/**
 * @param {unknown} value
 * @returns {'system' | 'light' | 'dark'}
 */
export function normalizeThemeChoice(value) {
  return THEME_CHOICES.includes(value) ? value : 'system';
}

/**
 * @param {unknown} choice
 * @param {boolean} systemPrefersDark
 * @returns {'light' | 'dark'}
 */
export function resolveTheme(choice, systemPrefersDark) {
  const normalized = normalizeThemeChoice(choice);
  if (normalized === 'system') return systemPrefersDark ? 'dark' : 'light';
  return normalized;
}

function readStoredChoice() {
  try {
    return normalizeThemeChoice(window.localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    // No window (tests) or storage blocked: follow the device.
    return 'system';
  }
}

let choice = readStoredChoice();
const listeners = new Set();

function notify() {
  listeners.forEach((listener) => listener());
}

export function getThemeChoice() {
  return choice;
}

/** @param {() => void} listener @returns {() => void} unsubscribe */
export function subscribeThemeChoice(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** @param {'system' | 'light' | 'dark'} next */
export function setThemeChoice(next) {
  choice = normalizeThemeChoice(next);
  try {
    if (choice === 'system') window.localStorage.removeItem(THEME_STORAGE_KEY);
    else window.localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // Storage blocked: the choice still holds for this visit.
  }
  notify();
}

/** Another tab changed the choice: pick it up here too. */
export function syncThemeChoiceFromStorage() {
  const stored = readStoredChoice();
  if (stored === choice) return;
  choice = stored;
  notify();
}

export function systemPrefersDark() {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.(DARK_QUERY).matches);
}

/** @returns {'light' | 'dark'} the theme the console shows right now */
export function currentConsoleTheme() {
  return resolveTheme(choice, systemPrefersDark());
}

/** Puts a theme on the page: the data-theme attribute and the browser bar. */
export function applyConsoleTheme(theme = currentConsoleTheme()) {
  const root = document.documentElement;
  if (theme === 'dark') root.dataset.theme = 'dark';
  else delete root.dataset.theme;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.content = BAR_COLOURS[theme];
}

export { DARK_QUERY };
