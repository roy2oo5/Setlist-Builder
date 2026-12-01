// Phone navigation (700px and below): a leather tab bar at the bottom of the
// screen with the four main pages and More. More opens a sheet with the
// remaining pages and the account actions (Team code, Sign out).
import React, { useEffect, useRef, useState } from 'react';
import { Ellipsis, KeyRound, LogOut, X } from 'lucide-react';
import { getAdminUser } from '../api/adminClient';
import { ICON_PROPS, PAGE_ICONS, roleLabel, signOut, visiblePages } from './AdminShell';
import { MORE_PAGE_IDS, TAB_PAGE_IDS, tabForPage } from './navigation';
import { TeamCodeDialog } from './TeamCodeDialog';
import { ThemeSwitch } from './ThemeSwitch';

const TAB_ICON_PROPS = { ...ICON_PROPS, size: 22 };
// Above the stylesheet's phone breakpoint (700px) the sidebar replaces the tab bar.
const DESKTOP_LAYOUT = '(min-width: 701px)';

export function MobileNav({ activePage, onNavigate }) {
  const user = getAdminUser();
  const pages = visiblePages(user);
  const tabPages = TAB_PAGE_IDS.map((id) => pages.find((page) => page.id === id)).filter(Boolean);
  const morePages = MORE_PAGE_IDS.map((id) => pages.find((page) => page.id === id)).filter(Boolean);
  const activeTab = tabForPage(activePage);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [teamCodeOpen, setTeamCodeOpen] = useState(false);
  const moreButtonRef = useRef(null);

  function closeSheet() {
    setSheetOpen(false);
    moreButtonRef.current?.focus();
  }

  function openFromSheet(pageID) {
    setSheetOpen(false);
    // Cancelling the unsaved-changes prompt keeps the page; give focus back
    // to More instead of losing it with the sheet.
    if (!onNavigate(pageID)) moreButtonRef.current?.focus();
  }

  // The sheet belongs to the page it opened on and to phone widths: close it
  // when the page changes (Back included) or the tab bar goes away (a phone
  // turned to landscape past 700px).
  useEffect(() => { setSheetOpen(false); }, [activePage]);
  useEffect(() => {
    const desktop = window.matchMedia(DESKTOP_LAYOUT);
    const closeOnDesktop = () => { if (desktop.matches) setSheetOpen(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);

  return <>
    <nav aria-label="Main navigation" className="tabbar">
      {tabPages.map((page) => {
        const Icon = PAGE_ICONS[page.id];
        const current = activeTab === page.id;
        return <button aria-current={current ? 'page' : undefined} className="tabbar__item" key={page.id} onClick={() => onNavigate(page.id)} type="button">
          <span className="tabbar__icon"><Icon {...TAB_ICON_PROPS} /></span>
          <span className="tabbar__label">{page.shortLabel}</span>
        </button>;
      })}
      <button aria-current={activeTab === 'more' ? 'page' : undefined} aria-expanded={sheetOpen} aria-haspopup="dialog" className="tabbar__item" onClick={() => setSheetOpen(true)} ref={moreButtonRef} type="button">
        <span className="tabbar__icon"><Ellipsis {...TAB_ICON_PROPS} /></span>
        <span className="tabbar__label">More</span>
      </button>
    </nav>
    {sheetOpen && <MoreSheet
      activePage={activePage}
      onClose={closeSheet}
      onOpenPage={openFromSheet}
      onOpenTeamCode={() => { setSheetOpen(false); setTeamCodeOpen(true); }}
      pages={morePages}
      user={user}
    />}
    <TeamCodeDialog onClose={() => { setTeamCodeOpen(false); moreButtonRef.current?.focus(); }} open={teamCodeOpen} />
  </>;
}

function MoreSheet({ activePage, onClose, onOpenPage, onOpenTeamCode, pages, user }) {
  const sheetRef = useRef(null);
  // The latest onClose, read at key time: the effect below runs once, when
  // the sheet opens, so a parent re-render never moves focus back to the top.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const sheet = sheetRef.current;
    sheet?.querySelector('.sheet-row')?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !sheet) return;
      // Keep Tab inside the sheet while it is open (it is modal).
      const focusable = [...sheet.querySelectorAll('button')];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!sheet.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  const bandName = user?.band?.name || 'Band workspace';
  return (
    <div className="sheet-scrim" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }} role="presentation">
      <section aria-label="More" aria-modal="true" className="more-sheet" ref={sheetRef} role="dialog">
        <header className="more-sheet__account">
          <span aria-hidden="true" className="avatar">{bandName.slice(0, 1).toUpperCase()}</span>
          <div>
            <strong>{bandName}</strong>
            <span>{user?.name || 'Leader'} · {roleLabel(user)}</span>
          </div>
          <button aria-label="Close" className="more-sheet__close" onClick={onClose} type="button"><X {...ICON_PROPS} size={20} /></button>
        </header>
        <div className="more-sheet__group">
          {pages.map((page) => {
            const Icon = PAGE_ICONS[page.id];
            return <button aria-current={activePage === page.id ? 'page' : undefined} className="sheet-row" key={page.id} onClick={() => onOpenPage(page.id)} type="button">
              <Icon {...ICON_PROPS} size={20} />{page.label}
            </button>;
          })}
        </div>
        <div className="more-sheet__group">
          <ThemeSwitch variant="sheet" />
        </div>
        <div className="more-sheet__group">
          <button className="sheet-row" onClick={onOpenTeamCode} type="button"><KeyRound {...ICON_PROPS} size={20} />Team code</button>
          <button className="sheet-row" onClick={signOut} type="button"><LogOut {...ICON_PROPS} size={20} />Sign out</button>
        </div>
      </section>
    </div>
  );
}
