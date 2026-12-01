// The admin workspace shell: sidebar, top bar and the page for the current URL.
import React, { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { getAdminUser } from '../api/adminClient';
import useAppNavigate from '../hooks/useAppNavigate';
import { pages, Sidebar, TeamCodeButton, SignOutButton } from './AdminShell';
import { AddSongPage } from './AddSongPage';
import { SongLibraryPage } from './SongLibraryPage';
import { TeamMembersPage } from './TeamMembersPage';
import { ChordBuilderPage } from './ChordBuilderPage';
import { EditSongPage } from './EditSongPage';
import { ViewSetlistPage } from './ViewSetlistPage';
import { SetlistBuilderPage } from './SetlistBuilderPage';
import '../styles.css';

export function Workspace({ onViewStage }) {
  const location = useLocation();
  const routePage = location.pathname === '/admin/members'
    ? 'team-members'
    : location.pathname === '/admin/songs/new/chords'
    ? 'chord-builder'
    : location.pathname.startsWith('/admin/songs/new')
      ? 'add-song'
    : /\/admin\/songs\/[^/]+\/edit\/(chords|lyrics)$/.test(location.pathname)
      ? 'edit-song'
    : location.pathname === '/admin/setlists/view'
      ? 'view-setlist'
    : location.pathname.startsWith('/admin/setlists')
      ? 'setlist-builder'
      : location.pathname.startsWith('/admin/songs')
        ? 'library'
        : 'setlist-builder';
  // Derived, not copied into state: a state copy lags the URL by one render,
  // which would mount the previous page against the new route.
  const activePage = routePage;
  const appNavigate = useAppNavigate();
  const mainRef = useRef(null);
  const routeKey = `${location.pathname}${location.search}`;
  const firstRoute = useRef(routeKey);
  const page = pages.find((item) => item.id === activePage)
    ?? (activePage === 'edit-song' ? { label: location.pathname.endsWith('/lyrics') ? 'Edit Lyrics' : 'Edit Chords', icon: '✎' } : pages[0]);

  function navigatePage(pageID) {
    const routes = {
      'setlist-builder': '/admin/setlists',
      'view-setlist': '/admin/setlists/view',
      library: '/admin/songs',
      'add-song': '/admin/songs/new',
      'chord-builder': '/admin/songs/new/chords',
      'team-members': '/admin/members',
      'edit-song': '/admin/songs',
    };
    appNavigate(routes[pageID] || '/admin/songs');
  }

  useEffect(() => {
    document.title = `${page.label} | Setlist Builder`;
  }, [page.label]);

  useEffect(() => {
    // Full page loads used to reset these; in-app navigation has to.
    if (firstRoute.current === routeKey) return;
    firstRoute.current = null;
    window.scrollTo(0, 0);
    // A notice that asked for focus (Undo after a keyboard delete) keeps it.
    if (!document.activeElement?.closest('.notice')) mainRef.current?.focus({ preventScroll: true });
  }, [routeKey]);

  return (
    <div className="app-shell">
      <Sidebar activePage={activePage} onNavigate={navigatePage} onViewStage={onViewStage} />
      <main className="main-content" ref={mainRef} tabIndex={-1}>
        <header className="topbar">
          <div className="breadcrumb"><span>{getAdminUser()?.band?.name || 'Band'}</span><b>/</b><strong>{page.label}</strong></div>
          <div className="topbar-actions">
            <TeamCodeButton />
            <span className="profile-button"><span aria-hidden="true" className="avatar avatar--small">{(getAdminUser()?.name || 'L').slice(0, 1).toUpperCase()}</span><span className="hide-mobile">{getAdminUser()?.name || 'Leader'}</span></span>
            <SignOutButton />
          </div>
        </header>
        <React.Fragment key={routeKey}>
        {activePage === 'library' ? <SongLibraryPage onAddSong={() => navigatePage('add-song')} /> : activePage === 'team-members' ? <TeamMembersPage /> : activePage === 'add-song' ? <AddSongPage /> : activePage === 'chord-builder' ? <ChordBuilderPage /> : activePage === 'edit-song' ? location.pathname.endsWith('/chords') ? <ChordBuilderPage editSongId={location.pathname.split('/')[3]} /> : <EditSongPage /> : activePage === 'setlist-builder' ? <SetlistBuilderPage /> : activePage === 'view-setlist' ? <ViewSetlistPage /> : <div className="content"><div className="page-heading"><h1>{page.label}</h1></div><section className="empty-state"><span className="empty-state__icon">{page.icon}</span><h2>{page.label}</h2><p>No content configured.</p></section></div>}
        </React.Fragment>
      </main>
    </div>
  );
}
