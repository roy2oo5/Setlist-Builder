/**
 * The admin console's pages, in sidebar order. This one list drives the
 * desktop sidebar, the phone tab bar and its More sheet, and each page's URL.
 * Labels are the full names; shortLabel is the phone tab bar's one word.
 */
export const PAGES = [
  { id: 'setlist-builder', label: 'Setlist Builder', shortLabel: 'Builder', route: '/admin/setlists' },
  { id: 'view-setlist', label: 'View Setlist', shortLabel: 'Setlists', route: '/admin/setlists/view' },
  { id: 'library', label: 'Song Library', shortLabel: 'Songs', route: '/admin/songs' },
  { id: 'add-song', label: 'Add Song', route: '/admin/songs/new' },
  { id: 'chord-builder', label: 'Chord Builder', route: '/admin/songs/new/chords' },
  { id: 'team-members', label: 'Team Members', route: '/admin/members', leaderOnly: true },
  { id: 'stage', label: 'Stage View', shortLabel: 'Stage', route: '/admin/stage' },
];

/** Pages with their own tab on phones, in tab bar order. */
export const TAB_PAGE_IDS = ['setlist-builder', 'view-setlist', 'library', 'stage'];

/** Pages reached from the phone tab bar's More sheet. */
export const MORE_PAGE_IDS = ['add-song', 'chord-builder', 'team-members'];

const EDIT_SONG_PATH = /^\/admin\/songs\/[^/]+\/edit\/(chords|lyrics)$/;

/**
 * The page a workspace URL shows. Matches like the router: any case, with or
 * without a trailing slash. Unknown admin URLs open the Setlist Builder.
 * @param {string} pathname
 * @returns {string} a PAGES id, or 'edit-song'
 */
export function pageForPath(pathname) {
  const path = String(pathname || '').toLowerCase().replace(/(.)\/+$/, '$1');
  if (path === '/admin/members') return 'team-members';
  if (path === '/admin/stage') return 'stage';
  if (path === '/admin/songs/new/chords') return 'chord-builder';
  if (path.startsWith('/admin/songs/new')) return 'add-song';
  if (EDIT_SONG_PATH.test(path)) return 'edit-song';
  if (path === '/admin/setlists/view') return 'view-setlist';
  if (path.startsWith('/admin/setlists')) return 'setlist-builder';
  if (path.startsWith('/admin/songs')) return 'library';
  return 'setlist-builder';
}

/**
 * @param {string} pageID
 * @returns {string} the URL that opens the page
 */
export function routeForPage(pageID) {
  return PAGES.find((page) => page.id === pageID)?.route || '/admin/songs';
}

/**
 * The phone tab that shows as current on a page. Song tasks (adding, chords,
 * editing) belong to the Songs tab because the library is where they start;
 * anything else without its own tab lives under More.
 * @param {string} pageID
 * @returns {string} a TAB_PAGE_IDS entry, or 'more'
 */
export function tabForPage(pageID) {
  if (TAB_PAGE_IDS.includes(pageID)) return pageID;
  if (pageID === 'add-song' || pageID === 'chord-builder' || pageID === 'edit-song') return 'library';
  return 'more';
}
