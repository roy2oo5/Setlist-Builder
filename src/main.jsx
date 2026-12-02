import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { registerServiceWorker } from './registerServiceWorker';
import './base.css';

registerServiceWorker();

// A deploy replaces the chunk files an open tab expects. When one fails to
// load, reload once to pick up the current build; if that already happened
// in the last half minute, let the error screen explain instead of looping.
window.addEventListener('vite:preloadError', (event) => {
  try {
    const key = 'setlist_chunk_reload';
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 30000) return;
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  } catch {
    // Storage blocked: fall through to the error screen.
  }
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
