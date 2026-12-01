import { useEffect, useRef } from 'react';
import { leaveGuard } from '../utils/leaveGuard';

/**
 * Registers this component's unsaved work with the app-wide leave guard.
 * While it is dirty the browser asks before the page unloads; admin
 * navigation does full page loads, so that covers the sidebar too.
 * To navigate on purpose (after a delete), call leaveGuard.allowLeave() first.
 *
 * @param {boolean} isDirty
 */
export default function useUnsavedChangesGuard(isDirty) {
  const source = useRef({});

  useEffect(() => {
    const id = source.current;
    leaveGuard.setDirty(id, isDirty);
    return () => leaveGuard.setDirty(id, false);
  }, [isDirty]);
}
