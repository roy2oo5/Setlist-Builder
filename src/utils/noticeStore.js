/**
 * A tiny store for non-blocking notices (the replacement for window.alert).
 *
 * Errors stay until the person dismisses them, so a message is never lost
 * while they look away. Info notices clear themselves. The same message is
 * never stacked twice, and only the newest few are kept on screen.
 */

export const INFO_TIMEOUT_MS = 5000;
export const MAX_NOTICES = 3;

/**
 * @typedef {{ label: string, onAction: () => void, onHold?: () => void, onRelease?: () => void, onEvict?: () => void }} NoticeAction
 * @typedef {{ id: number, message: string, tone: 'error' | 'info', sticky: boolean, action?: NoticeAction }} Notice
 */

export function createNoticeStore() {
  /** @type {Notice[]} */
  let notices = [];
  let nextId = 1;
  const listeners = new Set();
  const timers = new Map();

  const emit = () => listeners.forEach((listener) => listener());

  function clearTimer(id) {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }

  function dismiss(id) {
    clearTimer(id);
    const remaining = notices.filter((notice) => notice.id !== id);
    if (remaining.length === notices.length) return;
    notices = remaining;
    emit();
  }

  function scheduleDismiss(notice) {
    clearTimer(notice.id);
    if (notice.tone === 'info' && !notice.sticky) timers.set(notice.id, setTimeout(() => dismiss(notice.id), INFO_TIMEOUT_MS));
  }

  /**
   * @param {string} message
   * @param {{ tone?: 'error' | 'info', sticky?: boolean, action?: NoticeAction }} [options]
   *   sticky: stays until dismissed in code (used with an action such as Undo)
   * @returns {number | null} the notice id, or null when the message is empty
   */
  function push(message, { tone = 'error', sticky = false, action } = {}) {
    const text = String(message ?? '').trim();
    if (!text) return null;
    // Notices with an action (Undo) are never merged: each belongs to one item.
    const existing = action ? null : notices.find((notice) => notice.message === text && notice.tone === tone && !notice.action);
    if (existing) {
      scheduleDismiss(existing);
      return existing.id;
    }
    const notice = { id: nextId, message: text, tone, sticky, ...(action ? { action } : {}) };
    nextId += 1;
    let kept = [...notices, notice];
    const evicted = [];
    while (kept.length > MAX_NOTICES) {
      // Drop the oldest info notice first: an error stays until it is read.
      const oldestInfo = kept.findIndex((item) => item.tone === 'info' && item !== notice);
      const dropIndex = oldestInfo >= 0 ? oldestInfo : 0;
      clearTimer(kept[dropIndex].id);
      evicted.push(kept[dropIndex]);
      kept = kept.filter((_, index) => index !== dropIndex);
    }
    notices = kept;
    scheduleDismiss(notice);
    emit();
    // A dropped notice's action can no longer be offered (Undo off screen).
    evicted.forEach((item) => item.action?.onEvict?.());
    return notice.id;
  }

  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return { push, dismiss, subscribe, getSnapshot: () => notices };
}

const QUEUE_KEY = 'band_notice';

function browserSession() {
  return typeof sessionStorage === 'undefined' ? null : sessionStorage;
}

/**
 * Keeps a notice for the next page load, for messages raised just before a
 * full navigation (sign out, for example) that would otherwise be lost.
 */
export function queueNoticeForNextPage(message, { tone = 'error' } = {}, storage = browserSession()) {
  try {
    storage?.setItem(QUEUE_KEY, JSON.stringify({ message: String(message), tone }));
  } catch {
    // Storage can be unavailable (private browsing, quota); the notice is best effort.
  }
}

/** Returns the queued notice once and clears it, or null. */
export function takeQueuedNotice(storage = browserSession()) {
  try {
    const raw = storage?.getItem(QUEUE_KEY);
    storage?.removeItem(QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.message === 'string' ? { message: parsed.message, tone: parsed.tone === 'info' ? 'info' : 'error' } : null;
  } catch {
    return null;
  }
}

const sharedStore = createNoticeStore();

export const noticeStore = sharedStore;

/** Shows a notice in the app's notice area. Errors by default. */
export function showNotice(message, options) {
  return sharedStore.push(message, options);
}
