// Admin stage player: step through one setlist's songs, full screen. The
// setlist picker before it is a workspace page (StagePickerPage).
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AArrowDown, AArrowUp, ChevronLeft, ChevronRight, Moon, Pause, Play, Search, SlidersHorizontal } from 'lucide-react';
import { adminRequest } from '../api/adminClient';
import { APP_NAME } from '../brand';
import { loadDeviceSettings, saveDeviceSettings } from '../db/stageStore';
import useStageLeader from '../hooks/useStageLeader';
import { applyConsoleTheme, currentConsoleTheme } from '../utils/consoleTheme';
import { transposeChord, transposeContent } from '../utils/chordPro';
import { clampTranspose } from '../utils/gigTranspose';
import { StageSongLyrics } from './StageSongLyrics';
import '../styles.css';

// The browser bar colour in index.html, restored when the player closes.
const APP_THEME_COLOR = '#5a4637';
const TOOL_ICON = { 'aria-hidden': true, size: 16, strokeWidth: 2 };
const MIN_FONT_SCALE = 0.85;
const MAX_FONT_SCALE = 1.5;

export function ViewSongPage() {
  const [viewMode, setViewMode] = useState('both');
  const [fontScale, setFontScale] = useState(1);
  const [autoScroll, setAutoScroll] = useState(false);
  // Dark stage mode is a device setting shared with the members' Stage View:
  // the same phone under the same lights wants the same theme in both. Until
  // it is set, follow the console's own theme (no bright flash from a dark
  // console into the player).
  const [dark, setDark] = useState(() => {
    const stageTheme = loadDeviceSettings().theme;
    return stageTheme ? stageTheme === 'dark' : currentConsoleTheme() === 'dark';
  });
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [setlists, setSetlists] = useState([]);
  const [songs, setSongs] = useState([]);
  const [search, setSearch] = useState('');
  const [activeCategoryID, setActiveCategoryID] = useState('');
  const [activeEntryKey, setActiveEntryKey] = useState('');
  const [transposeByEntry, setTransposeByEntry] = useState({});
  const readerRef = useRef(null);
  const mainRef = useRef(null);
  const songNodes = useRef(new Map());
  const location = useLocation();
  const navigate = useNavigate();
  const setlistID = location.pathname.split('/')[3] || '';
  // Band members' Stage View follows this player: song, key and scroll.
  const leader = useStageLeader(setlistID);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    Promise.all([adminRequest('/api/admin/setlists'), adminRequest('/api/admin/songs')])
      .then(([loadedSetlists, loadedSongs]) => {
        if (cancelled) return;
        setSetlists(loadedSetlists);
        setSongs(loadedSongs);
        if (setlistID && !loadedSetlists.some((setlist) => setlist.id === setlistID)) {
          setLoadError('The selected setlist could not be found.');
        }
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [setlistID]);

  const selectedSetlist = setlists.find((setlist) => setlist.id === setlistID) || null;

  function toggleDark() {
    const next = !dark;
    setDark(next);
    saveDeviceSettings({ ...loadDeviceSettings(), theme: next ? 'dark' : 'light' });
  }

  // Theme effects are layout effects: they run before the browser paints, so
  // neither entering nor leaving the player shows one frame in the wrong theme.
  // Dark paints the whole page and the browser bar black (index.html does the
  // same before the app loads, so a dark room never sees a light flash).
  useLayoutEffect(() => {
    const root = document.documentElement;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    root.style.background = dark ? '#000' : '';
    if (themeColor) themeColor.content = dark ? '#000000' : APP_THEME_COLOR;
    return () => {
      root.style.background = '';
      if (themeColor) themeColor.content = APP_THEME_COLOR;
    };
  }, [dark]);

  // The player draws its own Dark with the night tokens over the light ones,
  // so the console's dark tokens stay off here. Leaving puts them back; this
  // is declared after the effect above so its cleanup runs last and the
  // console's browser bar colour wins.
  useLayoutEffect(() => {
    delete document.documentElement.dataset.theme;
    return () => applyConsoleTheme();
  }, []);

  // The picker's card is gone once the player opens: start keyboard and
  // screen reader focus here rather than on the page body.
  useEffect(() => { mainRef.current?.focus({ preventScroll: true }); }, []);

  useEffect(() => {
    document.title = `${selectedSetlist?.gigName ? `${selectedSetlist.gigName} | ` : ''}Stage View | ${APP_NAME}`;
  }, [selectedSetlist?.gigName]);
  const songsById = new Map(songs.map((song) => [song.id, song]));
  const entries = (selectedSetlist?.categories || []).flatMap((category, categoryIndex) =>
    (category.songIds || []).map((songID, songIndex) => {
      const song = songsById.get(songID);
      return song ? {
        category,
        categoryIndex,
        key: `${categoryIndex}:${category.id}:${songID}:${songIndex}`,
        song,
        songIndex,
      } : null;
    }).filter(Boolean)
  );

  useEffect(() => {
    if (!selectedSetlist) return;
    const firstEntry = entries[0];
    setActiveEntryKey(firstEntry?.key || '');
    setActiveCategoryID(firstEntry?.category.id || selectedSetlist.categories?.[0]?.id || '');
    setTransposeByEntry({});
    setSearch('');
    if (readerRef.current) readerRef.current.scrollTop = 0;
    // Opening a setlist brings the band to its first song.
    leader.announceJump(firstEntry, 0);
  }, [selectedSetlist, setlistID]);

  useEffect(() => {
    if (!autoScroll) return undefined;
    const timer = window.setInterval(() => readerRef.current?.scrollBy({ top: 1, behavior: 'instant' }), 40);
    return () => window.clearInterval(timer);
  }, [autoScroll]);

  function jumpToEntry(entry) {
    if (!entry) return;
    setActiveEntryKey(entry.key);
    setActiveCategoryID(entry.category.id);
    setSearch('');
    leader.announceJump(entry, transposeByEntry[entry.key] || 0);
    songNodes.current.get(entry.key)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // The entry whose card has reached the top of the reader.
  function visibleEntryIn(reader) {
    const threshold = reader.getBoundingClientRect().top + 48;
    let visibleEntry = entries[0];
    entries.forEach((entry) => {
      const node = songNodes.current.get(entry.key);
      if (node && node.getBoundingClientRect().top <= threshold) visibleEntry = entry;
    });
    return visibleEntry;
  }

  // One element per lyric line, the same lines members' Stage View lists.
  function lyricLinesOf(entry) {
    const lyrics = songNodes.current.get(entry.key)?.querySelector('.stage-live-lyrics');
    return lyrics ? Array.from(lyrics.children) : [];
  }

  function handleReaderScroll(event) {
    const reader = event.currentTarget;
    const visibleEntry = visibleEntryIn(reader);
    if (visibleEntry) {
      setActiveEntryKey(visibleEntry.key);
      setActiveCategoryID(visibleEntry.category.id);
      leader.announceScroll(visibleEntry, transposeByEntry[visibleEntry.key] || 0, reader, lyricLinesOf(visibleEntry));
    }
  }

  // Once a scroll stops (a jump's smooth scroll included), tell the band
  // exactly where the player landed. Read through a ref: the listener stays
  // while entries and keys change.
  const scrollEndRef = useRef(() => {});
  scrollEndRef.current = () => {
    const reader = readerRef.current;
    const visibleEntry = reader && visibleEntryIn(reader);
    if (visibleEntry) leader.announceScrollEnd(visibleEntry, transposeByEntry[visibleEntry.key] || 0, reader, lyricLinesOf(visibleEntry));
  };
  const readerReady = Boolean(selectedSetlist) && !loading && !loadError;
  useEffect(() => {
    const reader = readerRef.current;
    if (!readerReady || !reader) return undefined;
    const handleScrollEnd = () => scrollEndRef.current();
    reader.addEventListener('scrollend', handleScrollEnd);
    return () => reader.removeEventListener('scrollend', handleScrollEnd);
  }, [readerReady]);

  function changeTranspose(entry, transpose) {
    // The band's devices keep within an octave either way, as Stage View does.
    const next = clampTranspose(transpose);
    if (next === (transposeByEntry[entry.key] || 0)) return;
    setTransposeByEntry((current) => ({ ...current, [entry.key]: next }));
    leader.announceTranspose(entry, next);
  }

  const activeEntryIndex = entries.findIndex((entry) => entry.key === activeEntryKey);
  const activeEntry = entries[activeEntryIndex] || null;
  const searchResults = search.trim()
    ? entries.filter(({ category, song }) => `${song.title || ''} ${song.artist || ''} ${category.name || ''}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8)
    : [];

  return (
    <div className="stage-app-shell">
      <main className={`view-stage ${dark ? 'view-stage--dark' : ''}`} ref={mainRef} tabIndex={-1}>
        <header className={`stage-toolbar ${optionsOpen ? 'stage-toolbar--options-open' : ''}`}>
          <div className="stage-toolbar__left">
            <button className="stage-back" onClick={() => navigate('/admin/stage')} type="button"><ChevronLeft {...TOOL_ICON} size={18} />All setlists</button>
            <h1>{selectedSetlist?.gigName || 'Stage View'}</h1>
            {selectedSetlist && (
              <span className={leader.connected ? 'stage-live-badge is-live' : 'stage-live-badge'} role="status" title="Band members' Stage View follows this player while it is live">
                {leader.connected ? 'Live' : 'Not live'}
              </span>
            )}
            {selectedSetlist && (
              <button aria-controls="stage-options" aria-expanded={optionsOpen} className="stage-control stage-options-toggle" onClick={() => setOptionsOpen((open) => !open)} type="button">
                <SlidersHorizontal {...TOOL_ICON} />Options
              </button>
            )}
          </div>
          {selectedSetlist && (
            <div className="stage-controls">
              <button className="stage-control" disabled={activeEntryIndex <= 0} onClick={() => jumpToEntry(entries[activeEntryIndex - 1])} type="button"><ChevronLeft {...TOOL_ICON} />Previous</button>
              <button className="stage-control" disabled={activeEntryIndex < 0 || activeEntryIndex >= entries.length - 1} onClick={() => jumpToEntry(entries[activeEntryIndex + 1])} type="button">Next<ChevronRight {...TOOL_ICON} /></button>
              {/* Desktop shows these in the same row (display: contents);
                  phones fold them behind the Options button to keep the
                  lyrics on screen. */}
              <div className="stage-options" id="stage-options">
                <div className="stage-song-search">
                  <Search {...TOOL_ICON} className="stage-song-search__icon" size={15} />
                  <input aria-label="Search songs in this setlist" onChange={(event) => setSearch(event.target.value)} placeholder="Search songs" value={search} />
                  {search.trim() && (
                    <div className="stage-search-results">
                      {searchResults.length ? searchResults.map((entry) => (
                        <button key={entry.key} onClick={() => jumpToEntry(entry)} type="button">
                          <strong>{entry.song.title}</strong><span>{entry.category.name}</span>
                        </button>
                      )) : <p>No matching songs.</p>}
                    </div>
                  )}
                </div>
                <div aria-label="Show" className="stage-mode" role="group">
                  <button aria-pressed={viewMode === 'both'} onClick={() => setViewMode('both')} type="button">Chords &amp; lyrics</button>
                  <button aria-pressed={viewMode === 'vocalist'} onClick={() => setViewMode('vocalist')} type="button">Vocalist</button>
                </div>
                <div aria-label="Text size" className="font-control" role="group">
                  <button aria-label="Smaller text" disabled={fontScale <= MIN_FONT_SCALE} onClick={() => setFontScale((value) => Math.max(MIN_FONT_SCALE, value - .1))} type="button"><AArrowDown {...TOOL_ICON} /></button>
                  <output aria-live="polite">{Math.round(fontScale * 100)}%</output>
                  <button aria-label="Larger text" disabled={fontScale >= MAX_FONT_SCALE} onClick={() => setFontScale((value) => Math.min(MAX_FONT_SCALE, value + .1))} type="button"><AArrowUp {...TOOL_ICON} /></button>
                </div>
                <button aria-pressed={autoScroll} className="stage-control" onClick={() => setAutoScroll((value) => !value)} type="button">{autoScroll ? <Pause {...TOOL_ICON} /> : <Play {...TOOL_ICON} />}Auto scroll</button>
                <button aria-pressed={dark} className="stage-control" onClick={toggleDark} title="Dark stage mode" type="button"><Moon {...TOOL_ICON} />Dark</button>
              </div>
            </div>
          )}
        </header>

        {loading ? (
          <p className="stage-empty-state">{'Loading setlist...'}</p>
        ) : loadError || !selectedSetlist ? (
          <p className="stage-empty-state" role="alert">{loadError || 'The selected setlist could not be found.'}</p>
        ) : (
          <div className="stage-player-layout">
            <aside className="stage-category-nav">
              <h2>Categories</h2>
              {(selectedSetlist.categories || []).map((category) => {
                const categorySongCount = entries.filter((entry) => entry.category.id === category.id).length;
                const firstEntry = entries.find((entry) => entry.category.id === category.id);
                return (
                  <button
                    aria-current={activeCategoryID === category.id ? 'true' : undefined}
                    className={activeCategoryID === category.id ? 'stage-category-link stage-category-link--active' : 'stage-category-link'}
                    key={category.id}
                    onClick={() => {
                      setActiveCategoryID(category.id);
                      if (firstEntry) jumpToEntry(firstEntry);
                    }}
                    type="button"
                  >
                    <span>{category.name}</span><small>{categorySongCount}</small>
                  </button>
                );
              })}
            </aside>
            <section aria-label="Setlist songs" className="stage-reader" onScroll={handleReaderScroll} ref={readerRef}>
              {entries.length === 0 ? <p className="stage-empty-state">This setlist has no songs.</p> : entries.map((entry, index) => {
                const transposeBy = transposeByEntry[entry.key] || 0;
                const displayedKey = entry.song.defaultKey ? transposeChord(entry.song.defaultKey, transposeBy) : 'Not set';
                return (
                  <article
                    className={activeEntryKey === entry.key ? 'stage-song-card stage-song-card--active' : 'stage-song-card'}
                    data-stage-category={entry.category.id}
                    data-stage-entry={entry.key}
                    key={entry.key}
                    ref={(node) => {
                      if (node) songNodes.current.set(entry.key, node);
                      else songNodes.current.delete(entry.key);
                    }}
                  >
                    <header className="stage-song-heading">
                      <div>
                        <h2>{entry.song.title}</h2>
                        <p>{entry.song.artist || 'Unknown artist'} · {entry.category.name} · {index + 1} of {entries.length}</p>
                      </div>
                      <div className="stage-song-tools">
                        <span className="stage-song-scale">Scale <strong>{displayedKey}</strong></span>
                        <div className="stage-transpose-control">
                          <span>Transpose</span>
                          <button aria-label={`Transpose ${entry.song.title} down one semitone`} onClick={() => changeTranspose(entry, transposeBy - 1)} type="button">−</button>
                          <output>{transposeBy > 0 ? `+${transposeBy}` : transposeBy}</output>
                          <button aria-label={`Transpose ${entry.song.title} up one semitone`} onClick={() => changeTranspose(entry, transposeBy + 1)} type="button">+</button>
                        </div>
                      </div>
                    </header>
                    {entry.song.content?.trim() ? (
                      <div className="stage-song-lyrics" style={{ fontSize: `${fontScale}em` }}>
                        <StageSongLyrics content={transposeContent(entry.song.content, transposeBy)} viewMode={viewMode} />
                      </div>
                    ) : <p className="stage-song-no-lyrics">No lyrics or chords added.</p>}
                  </article>
                );
              })}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
