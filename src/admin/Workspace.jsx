// The admin workspace shell: sidebar, top bar and the page for the current URL.
// Phones swap the sidebar and top bar for MobileNav's bottom tab bar.
import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { getAdminUser } from '../api/adminClient';
import useAppNavigate from '../hooks/useAppNavigate';
import { Sidebar, TeamCodeButton, SignOutButton } from './AdminShell';
import { MobileNav } from './MobileNav';
import { PAGES, pageForPath, routeForPage } from './navigation';
import { AddSongPage } from './AddSongPage';
import { SongLibraryPage } from './SongLibraryPage';
import { TeamMembersPage } from './TeamMembersPage';
import { ChordBuilderPage } from './ChordBuilderPage';
import { EditSongPage } from './EditSongPage';
import { ViewSetlistPage } from './ViewSetlistPage';
import { SetlistBuilderPage } from './SetlistBuilderPage';
import { StagePickerPage } from './StagePickerPage';
import '../styles.css';

function pageLabel(pageID, pathname) {
  if (pageID === 'edit-song') return pathname.endsWith('/lyrics') ? 'Edit Lyrics' : 'Edit Chords';
  return PAGES.find((page) => page.id === pageID)?.label || PAGES[0].label;
}

export function Workspace() {
  const location = useLocation();
  // Derived, not copied into state: a state copy lags the URL by one render,
  // which would mount the previous page against the new route.
  const activePage = pageForPath(location.pathname);
  const label = pageLabel(activePage, location.pathname);
  const appNavigate = useAppNavigate();
  const mainRef = useRef(null);
  const routeKey = `${location.pathname}${location.search}`;
  const firstRoute = useRef(routeKey);
  // POP is a page load (or Back); PUSH means another screen sent us here,
  // such as the stage player's All Setlists button.
  const navigationType = useNavigationType();
  const arrivedInApp = useRef(navigationType !== 'POP');
  const user = getAdminUser();

  const navigatePage = (pageID) => appNavigate(routeForPage(pageID));
  const editSongID = location.pathname.split('/')[3];
  const pageContent = {
    'setlist-builder': () => <SetlistBuilderPage />,
    'view-setlist': () => <ViewSetlistPage />,
    library: () => <SongLibraryPage onAddSong={() => navigatePage('add-song')} />,
    'add-song': () => <AddSongPage />,
    'chord-builder': () => <ChordBuilderPage />,
    'edit-song': () => location.pathname.endsWith('/chords') ? <ChordBuilderPage editSongId={editSongID} /> : <EditSongPage />,
    'team-members': () => <TeamMembersPage />,
    stage: () => <StagePickerPage />,
  }[activePage];

  useEffect(() => {
    document.title = `${label} | Setlist Builder`;
  }, [label]);

  useEffect(() => {
    // Full page loads used to reset these; in-app navigation has to. The
    // first route only needs it when we arrived from another screen.
    if (firstRoute.current === routeKey && !arrivedInApp.current) return;
    firstRoute.current = null;
    arrivedInApp.current = false;
    mainRef.current?.scrollTo(0, 0);
    // A notice that asked for focus (Undo after a keyboard delete) keeps it.
    if (!document.activeElement?.closest('.notice')) mainRef.current?.focus({ preventScroll: true });
  }, [routeKey]);

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={navigatePage} />
      <main className="main-content" ref={mainRef} tabIndex={-1}>
        <header className="topbar">
          <div className="breadcrumb"><span>{user?.band?.name || 'Band'}</span><b aria-hidden="true">/</b><strong>{label}</strong></div>
          <div className="topbar-actions">
            <TeamCodeButton />
            <span className="profile-button"><span aria-hidden="true" className="avatar avatar--small">{(user?.name || 'L').slice(0, 1).toUpperCase()}</span>{user?.name || 'Leader'}</span>
            <SignOutButton />
          </div>
        </header>
        <React.Fragment key={routeKey}>{pageContent()}</React.Fragment>
      </main>
      <MobileNav activePage={activePage} onNavigate={navigatePage} />
    </div>
  );
}
