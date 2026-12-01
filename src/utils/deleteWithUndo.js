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
  const scheduled = undoableActions.schedule(id, request, {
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
        undoableActions.undo(id);
        closeNotice();
        if (focusWasInNotice) document.querySelector('.main-content')?.focus({ preventScroll: true });
      },
      onHold: () => undoableActions.pause(id),
      onRelease: () => undoableActions.resume(id),
    },
  });
  if (focusUndo) focusUndoButton(noticeId);
  return true;
}
