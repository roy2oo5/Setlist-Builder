/**
 * Undo instead of "Are you sure?": a destructive action is held for a short
 * window before it is sent, and can be cancelled until then.
 *
 * The item counts as gone (hidden) from the moment it is scheduled, so lists
 * drop it straight away and bring it back on undo or on failure. Timers live
 * outside any component, so the countdown survives in-app navigation; when
 * the page is closing, everything pending is sent at once with keepalive.
 * Once a request starts it can no longer be undone (onSending tells the UI).
 */

export const UNDO_WINDOW_MS = 10000;

/**
 * @param {{ windowMs?: number }} [options]
 */
export function createUndoableActions({ windowMs = UNDO_WINDOW_MS } = {}) {
  const pending = new Map();
  const done = new Set();
  const listeners = new Set();
  let snapshot = [];

  function emit() {
    snapshot = [...pending.keys(), ...done];
    listeners.forEach((listener) => listener());
  }

  function startTimer(id, action) {
    action.deadline = Date.now() + action.remaining;
    action.timer = setTimeout(() => commit(id), action.remaining);
  }

  async function commit(id, options = {}) {
    const action = pending.get(id);
    if (!action) return;
    clearTimeout(action.timer);
    pending.delete(id);
    done.add(id);
    emit();
    action.onSending?.();
    try {
      await action.run(options);
      action.onCommitted?.();
    } catch (error) {
      done.delete(id);
      emit();
      action.onFailed?.(error);
    }
  }

  return {
    /**
     * @param {string} id what the action removes, such as a song id
     * @param {(options: { keepalive?: boolean }) => Promise<unknown>} run sends the request
     * @param {{ onSending?: () => void, onCommitted?: () => void, onFailed?: (error: Error) => void }} [callbacks]
     * @returns {boolean} false when the item is already pending or gone
     */
    schedule(id, run, { onSending, onCommitted, onFailed } = {}) {
      if (pending.has(id) || done.has(id)) return false;
      const action = { run, onSending, onCommitted, onFailed, remaining: windowMs, timer: null, deadline: 0, paused: false };
      pending.set(id, action);
      startTimer(id, action);
      emit();
      return true;
    },
    undo(id) {
      const action = pending.get(id);
      if (!action) return false;
      clearTimeout(action.timer);
      pending.delete(id);
      emit();
      return true;
    },
    /** Stops the countdown, for example while the person reads the notice. */
    pause(id) {
      const action = pending.get(id);
      if (!action || action.paused) return;
      clearTimeout(action.timer);
      action.remaining = Math.max(0, action.deadline - Date.now());
      action.paused = true;
    },
    resume(id) {
      const action = pending.get(id);
      if (!action || !action.paused) return;
      action.paused = false;
      startTimer(id, action);
    },
    /** Sends one action now, for example when its Undo can no longer be shown. */
    commitNow(id, options) {
      return commit(id, options);
    },
    flushAll(options) {
      return Promise.all([...pending.keys()].map((id) => commit(id, options)));
    },
    isHidden: (id) => pending.has(id) || done.has(id),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Ids that are pending or done; a new array on every change. */
    getSnapshot: () => snapshot,
  };
}

export const undoableActions = createUndoableActions();

if (typeof window !== 'undefined') {
  // Send pending actions as the page goes away, so a delete the person did
  // not undo still happens if they close or reload within the window. Not on
  // a tab switch: that would end the undo window for someone glancing at
  // another app. If the browser kills the page first, the song survives.
  window.addEventListener('pagehide', () => { undoableActions.flushAll({ keepalive: true }); });
}
