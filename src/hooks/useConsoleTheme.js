import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';
import {
  DARK_QUERY,
  applyConsoleTheme,
  getThemeChoice,
  subscribeThemeChoice,
  syncThemeChoiceFromStorage,
  THEME_STORAGE_KEY,
} from '../utils/consoleTheme';

/** @returns {'system' | 'light' | 'dark'} the console's appearance choice */
export function useConsoleThemeChoice() {
  return useSyncExternalStore(subscribeThemeChoice, getThemeChoice, () => 'system');
}

/**
 * Keeps <html data-theme> in step with the choice for console screens
 * (workspace and login): on System it also follows the device as it switches
 * between light and dark, and a choice made in another tab applies here.
 */
export function useApplyConsoleTheme() {
  const choice = useConsoleThemeChoice();

  // A layout effect, so the theme is on before the screen first paints (for
  // example arriving from the stage player, which turns it off).
  useLayoutEffect(() => {
    applyConsoleTheme();
    if (choice !== 'system') return undefined;
    const query = window.matchMedia?.(DARK_QUERY);
    const followDevice = () => applyConsoleTheme();
    // Safari before 14 only has addListener. Checking again when the window
    // regains focus also covers a theme switched while it was in the background.
    if (query?.addEventListener) query.addEventListener('change', followDevice);
    else query?.addListener?.(followDevice);
    window.addEventListener('focus', followDevice);
    return () => {
      if (query?.removeEventListener) query.removeEventListener('change', followDevice);
      else query?.removeListener?.(followDevice);
      window.removeEventListener('focus', followDevice);
    };
  }, [choice]);

  useEffect(() => {
    const onStorage = (event) => {
      if (event.key === THEME_STORAGE_KEY) syncThemeChoiceFromStorage();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
}
