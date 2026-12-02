import { APP_NAME } from './brand';

/**
 * Registers the service worker (public/service-worker.js) for every screen,
 * not only Stage View, so the console installs as an app and Stage View is
 * saved for offline gigs whichever screen a device opens first. It waits for
 * the page's load event so the worker's own downloads never compete with the
 * first screen.
 */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const register = () => {
    navigator.serviceWorker.register('/service-worker.js').catch((error) => {
      console.warn(`${APP_NAME} could not be saved for offline use:`, error);
    });
  };
  // Called after load (a late import, say), waiting for it would never end.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
}
