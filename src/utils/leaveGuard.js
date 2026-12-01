/**
 * App-wide record of unsaved work, so code outside an editor (sign out, the
 * API client's expired-session redirect) can ask before leaving the page.
 *
 * Each editor marks itself dirty or clean. While anything is dirty, the
 * browser asks for confirmation before the page unloads, unless a caller
 * has said the navigation is intended (allowLeave).
 */

/**
 * @param {{ onDirtyChange?: (dirty: boolean) => void }} [options]
 */
export function createLeaveGuard({ onDirtyChange } = {}) {
  const dirtySources = new Set();
  let leavingOnPurpose = false;

  return {
    /** @param {unknown} source any stable identity, such as a ref object */
    setDirty(source, isDirty) {
      const wasDirty = dirtySources.size > 0;
      if (isDirty) dirtySources.add(source);
      else dirtySources.delete(source);
      const nowDirty = dirtySources.size > 0;
      if (nowDirty !== wasDirty) onDirtyChange?.(nowDirty);
    },
    hasUnsavedChanges: () => dirtySources.size > 0,
    shouldWarn: () => dirtySources.size > 0 && !leavingOnPurpose,
    /** Call right before a navigation that should happen without a prompt. */
    allowLeave() {
      leavingOnPurpose = true;
    },
    resetLeave() {
      leavingOnPurpose = false;
    },
  };
}

function warnBeforeUnload(event) {
  if (!leaveGuard.shouldWarn()) return;
  event.preventDefault();
  // Older browsers need returnValue set to show the prompt.
  event.returnValue = '';
}

const hasWindow = typeof window !== 'undefined';

// The listener exists only while something is unsaved: a permanent
// beforeunload listener can keep pages out of the back/forward cache.
export const leaveGuard = createLeaveGuard({
  onDirtyChange(dirty) {
    if (!hasWindow) return;
    if (dirty) window.addEventListener('beforeunload', warnBeforeUnload);
    else window.removeEventListener('beforeunload', warnBeforeUnload);
  },
});

if (hasWindow) {
  // A page restored from the back/forward cache is live again: protect it.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) leaveGuard.resetLeave();
  });
}
