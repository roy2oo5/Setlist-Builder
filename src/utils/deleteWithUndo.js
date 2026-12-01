import { noticeStore, showNotice } from './noticeStore';
import { undoableActions } from './undoableActions';

function focusUndoButton(noticeId) {
  window.requestAnimationFrame(() => {
    document.querySelector(`[data-notice-id="${noticeId}"] .notice__action`)?.focus();
  });
}

/**
 * Deletes with an undo window instead of a confirmation box. The item
 * disappears from lists straight away (see undoableActions), a notice offers
 * Undo, and the request is sent when the window ends.
 *
 * @param {object} options
 * @param {string} options.id what is deleted, such as a song id
 * @param {string} options.message what the notice says, for example 'Deleted "Saltwater".'
 * @param {string} options.failure prefix for the error notice if the request fails
 * @param {(requestOptions: { keepalive?: boolean }) => Promise<unknown>} options.request sends the delete
 * @param {boolean} [options.focusUndo] move keyboard focus to Undo (when the delete came from the keyboard)
 * @returns {boolean} false when the item is already being deleted
 */
export function deleteWithUndo({ id, message, failure, request, focusUndo = false }) {
  let noticeId = null;
  const closeNotice = () => noticeStore.dismiss(noticeId);
  // keepalive on every send, so a request that starts just before the page
  // closes is not cut off (a DELETE has no body, well inside the limit).
  const send = (options) => request({ ...options, keepalive: true });
  const scheduled = undoableActions.schedule(id, send, {
    // Once the request is on its way, Undo is no longer true: take it away.
    onSending: closeNotice,
    onCommitted: closeNotice,
    onFailed: (error) => {
      closeNotice();
      showNotice(`${failure} ${error.message}`);
    },
  });
  if (!scheduled) return false;
  noticeId = noticeStore.push(message, {
    tone: 'info',
    sticky: true,
    action: {
      label: 'Undo',
      onAction: () => {
        const focusWasInNotice = document.activeElement?.closest('.notice');
        const undone = undoableActions.undo(id);
        closeNotice();
        if (!undone) showNotice('Too late to undo: the delete had already been sent.', { tone: 'info' });
        if (focusWasInNotice) document.querySelector('.main-content')?.focus({ preventScroll: true });
      },
      onHold: () => undoableActions.pause(id),
      onRelease: () => undoableActions.resume(id),
      // Pushed off the stack by newer notices: send now rather than keep a
      // delete pending that the screen no longer shows.
      onEvict: () => { undoableActions.commitNow(id); },
    },
  });
  if (focusUndo) focusUndoButton(noticeId);
  return true;
}
