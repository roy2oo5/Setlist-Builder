// Navigation shared by the admin screens: the desktop sidebar, Team code and
// Sign out. Phones use MobileNav instead of the sidebar and top bar.
import React, { useRef, useState } from 'react';
import { Guitar, KeyRound, ListMusic, ListPlus, LogOut, MicVocal, Music, Plus, Users } from 'lucide-react';
import { adminRequest, clearAdminToken, getAdminUser } from '../api/adminClient';
import { APP_NAME } from '../brand';
import { BrandSymbol, BrandWordmark } from '../components/BrandLogo';
import { queueNoticeForNextPage } from '../utils/noticeStore';
import { leaveGuard } from '../utils/leaveGuard';
import { PAGES } from './navigation';
import { TeamCodeDialog } from './TeamCodeDialog';
import { ThemeSwitch } from './ThemeSwitch';

/** One outline icon per page, shared by the sidebar and the phone tab bar. */
export const PAGE_ICONS = {
  'setlist-builder': ListPlus,
  'view-setlist': ListMusic,
  library: Music,
  'add-song': Plus,
  'chord-builder': Guitar,
  'team-members': Users,
  stage: MicVocal,
};

/** The size and stroke every console icon uses (DESIGN.md, Navigation). */
export const ICON_PROPS = { 'aria-hidden': true, size: 18, strokeWidth: 1.75 };

/**
 * The pages this person can open: Team Members is for the Leader only.
 * @param {{ role?: string } | null} user
 */
export function visiblePages(user) {
  return PAGES.filter((page) => !page.leaderOnly || user?.role === 'leader');
}

export function roleLabel(user) {
  return user?.role === 'admin' ? 'Admin' : 'Leader';
}

export function Sidebar({ activePage, onNavigate }) {
  const user = getAdminUser();
  return <aside className="sidebar">
    <div className="brand">
      <div aria-hidden="true" className="brand__mark"><BrandSymbol className="brand__symbol" /></div>
      <BrandWordmark className="brand__wordmark" />
      <span className="visually-hidden">{APP_NAME}</span>
    </div>
    <nav className="sidebar__nav" aria-label="Main navigation">
      <span className="sidebar__label">Workspace</span>
      {visiblePages(user).map((page) => {
        const Icon = PAGE_ICONS[page.id];
        const current = activePage === page.id;
        return <button aria-current={current ? 'page' : undefined} className={`nav-item ${current ? 'nav-item--active' : ''}`} key={page.id} onClick={() => onNavigate(page.id)} type="button"><Icon {...ICON_PROPS} className="nav-item__icon" />{page.label}</button>;
      })}
    </nav>
    <ThemeSwitch variant="sidebar" />
    <div className="sidebar__footer">
      <span className="avatar" aria-hidden="true">{(user?.band?.name || 'B').slice(0, 1).toUpperCase()}</span>
      <div title={user?.band?.name || 'Band workspace'}>
        <strong>{user?.band?.name || 'Band workspace'}</strong>
        <span>{user?.name || 'Leader'} · {roleLabel(user)}</span>
      </div>
    </div>
  </aside>;
}

export function TeamCodeButton() {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef(null);
  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }
  return <>
    <button className="topbar-action" onClick={() => setOpen(true)} ref={buttonRef} type="button"><KeyRound {...ICON_PROPS} size={16} />Team code</button>
    <TeamCodeDialog onClose={close} open={open} />
  </>;
}

/** Ends the session here and on the server, then returns to the login page. */
export async function signOut() {
  if (leaveGuard.hasUnsavedChanges() && !window.confirm('You have unsaved changes. Sign out and lose them?')) return;
  leaveGuard.allowLeave();
  try {
    await adminRequest('/api/auth/logout', { method: 'POST' });
  } catch (error) {
    queueNoticeForNextPage(`You are signed out on this device, but the server could not end the session. ${error.message}`);
  } finally {
    clearAdminToken();
    window.location.assign('/admin/login');
  }
}

export function SignOutButton() {
  return <button className="topbar-action" onClick={signOut} type="button"><LogOut {...ICON_PROPS} size={16} />Sign out</button>;
}
