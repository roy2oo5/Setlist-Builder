import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { leaveGuard } from '../utils/leaveGuard';

export const UNSAVED_LEAVE_MESSAGE = 'You have unsaved changes. Leave this page without saving?';

/**
 * In-app navigation for the admin workspace. It swaps pages without a full
 * reload, so the browser's beforeunload prompt never fires: this asks
 * instead when an editor has unsaved changes.
 *
 * @returns {(to: string, options?: { skipUnsavedCheck?: boolean }) => boolean}
 *   true when the navigation happened.
 */
export default function useAppNavigate() {
  const navigate = useNavigate();
  return useCallback((to, { skipUnsavedCheck = false } = {}) => {
    if (!skipUnsavedCheck && leaveGuard.hasUnsavedChanges() && !window.confirm(UNSAVED_LEAVE_MESSAGE)) return false;
    navigate(to);
    return true;
  }, [navigate]);
}
