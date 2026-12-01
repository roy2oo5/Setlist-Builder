import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { noticeStore, showNotice, takeQueuedNotice } from '../utils/noticeStore';
import './notices.css';

function NoticeCard({ notice }) {
  const { action } = notice;
  // While the pointer or keyboard focus is on a notice with an action (Undo),
  // its countdown waits, so nobody loses the chance mid-read. It resumes only
  // when both have left, or when the card goes away (dismissed with x).
  const holds = useRef({ pointer: false, focus: false });
  const setHold = (kind, value) => {
    const wasHeld = holds.current.pointer || holds.current.focus;
    holds.current = { ...holds.current, [kind]: value };
    const isHeld = holds.current.pointer || holds.current.focus;
    if (!wasHeld && isHeld) action?.onHold?.();
    if (wasHeld && !isHeld) action?.onRelease?.();
  };
  useEffect(() => () => {
    if (holds.current.pointer || holds.current.focus) action?.onRelease?.();
  }, [action]);
  const holdProps = action?.onHold ? {
    onMouseEnter: () => setHold('pointer', true),
    onMouseLeave: () => setHold('pointer', false),
    onFocus: () => setHold('focus', true),
    onBlur: (event) => { if (!event.currentTarget.contains(event.relatedTarget)) setHold('focus', false); },
  } : {};
  return (
    <div className={`notice notice--${notice.tone}`} data-notice-id={notice.id} {...holdProps}>
      <p>{notice.message}</p>
      {action && <button className="notice__action" onClick={action.onAction} type="button">{action.label}</button>}
      <button aria-label="Dismiss" className="notice__dismiss" onClick={() => noticeStore.dismiss(notice.id)} type="button">×</button>
    </div>
  );
}

/**
 * Renders the app's notices. Mount once near the root.
 *
 * Two live regions stay in the DOM from the start so screen readers announce
 * what is added later, each notice exactly once: errors interrupt, info waits.
 */
export default function NoticeHost() {
  const notices = useSyncExternalStore(noticeStore.subscribe, noticeStore.getSnapshot);

  useEffect(() => {
    const queued = takeQueuedNotice();
    if (queued) showNotice(queued.message, { tone: queued.tone });
  }, []);

  return (
    <div className="notice-host">
      <div aria-live="assertive" className="notice-stack">
        {notices.filter((notice) => notice.tone === 'error').map((notice) => <NoticeCard key={notice.id} notice={notice} />)}
      </div>
      <div aria-live="polite" className="notice-stack">
        {notices.filter((notice) => notice.tone !== 'error').map((notice) => <NoticeCard key={notice.id} notice={notice} />)}
      </div>
    </div>
  );
}
