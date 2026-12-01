import React, { useEffect, useSyncExternalStore } from 'react';
import { noticeStore, showNotice, takeQueuedNotice } from '../utils/noticeStore';
import './notices.css';

function NoticeCard({ notice }) {
  return (
    <div className={`notice notice--${notice.tone}`}>
      <p>{notice.message}</p>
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
