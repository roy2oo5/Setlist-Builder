import { describe, expect, it } from 'vitest';
import { MORE_PAGE_IDS, PAGES, TAB_PAGE_IDS, pageForPath, routeForPage, tabForPage } from './navigation';

describe('pageForPath', () => {
  it.each([
    ['/admin/setlists', 'setlist-builder'],
    ['/admin/setlists?edit=abc', 'setlist-builder'],
    ['/admin/setlists/view', 'view-setlist'],
    ['/admin/songs', 'library'],
    ['/admin/songs/new', 'add-song'],
    ['/admin/songs/new/chords', 'chord-builder'],
    ['/admin/songs/abc123/edit/chords', 'edit-song'],
    ['/admin/songs/abc123/edit/lyrics', 'edit-song'],
    ['/admin/members', 'team-members'],
    ['/admin/stage', 'stage'],
    // The router allows a trailing slash and ignores case, so must this.
    ['/admin/stage/', 'stage'],
    ['/Admin/Members/', 'team-members'],
    ['/admin', 'setlist-builder'],
    ['/admin/unknown', 'setlist-builder'],
  ])('%s is the %s page', (path, page) => {
    expect(pageForPath(path.split('?')[0])).toBe(page);
  });
});

describe('routeForPage', () => {
  it('gives every listed page a URL that leads back to it', () => {
    for (const page of PAGES) {
      expect(pageForPath(routeForPage(page.id))).toBe(page.id);
    }
  });

  it('sends an unknown page to the song library', () => {
    expect(routeForPage('nope')).toBe('/admin/songs');
  });
});

describe('phone navigation', () => {
  it('shows four pages as tabs and the rest under More, each page once', () => {
    expect(TAB_PAGE_IDS).toHaveLength(4);
    const listed = [...TAB_PAGE_IDS, ...MORE_PAGE_IDS].sort();
    expect(listed).toEqual(PAGES.map((page) => page.id).sort());
  });

  it.each([
    ['setlist-builder', 'setlist-builder'],
    ['view-setlist', 'view-setlist'],
    ['library', 'library'],
    ['stage', 'stage'],
    // Song tasks keep the Songs tab lit: you reach them from the library.
    ['add-song', 'library'],
    ['chord-builder', 'library'],
    ['edit-song', 'library'],
    ['team-members', 'more'],
  ])('the %s page lights the %s tab', (page, tab) => {
    expect(tabForPage(page)).toBe(tab);
  });
});
