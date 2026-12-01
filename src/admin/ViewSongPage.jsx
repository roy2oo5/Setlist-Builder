// Admin stage page: pick a setlist and step through its songs.
import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { adminRequest } from '../api/adminClient';
import { transposeChord, transposeContent } from '../utils/chordPro';
import { Sidebar } from './AdminShell';
import { StageSongLyrics } from './StageSongLyrics';
import '../styles.css';

export function ViewSongPage() {
  const [viewMode, setViewMode] = useState('both');
  const [fontScale, setFontScale] = useState(1);
  const [autoScroll, setAutoScroll] = useState(false);
  const [oled, setOled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [setlists, setSetlists] = useState([]);
  const [songs, setSongs] = useState([]);
  const [search, setSearch] = useState('');
  const [activeCategoryID, setActiveCategoryID] = useState('');
  const [activeEntryKey, setActiveEntryKey] = useState('');
  const [transposeByEntry, setTransposeByEntry] = useState({});
  const readerRef = useRef(null);
  const songNodes = useRef(new Map());
  const location = useLocation();
  const setlistID = location.pathname.split('/')[3] || '';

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
    songNodes.current.get(entry.key)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleReaderScroll(event) {
    const threshold = event.currentTarget.getBoundingClientRect().top + 48;
    let visibleEntry = entries[0];
    entries.forEach((entry) => {
      const node = songNodes.current.get(entry.key);
      if (node && node.getBoundingClientRect().top <= threshold) visibleEntry = entry;
    });
    if (visibleEntry) {
      setActiveEntryKey(visibleEntry.key);
      setActiveCategoryID(visibleEntry.category.id);
    }
  }

  function navigateWorkspace(pageID) {
    const routes = {
      'setlist-builder': '/admin/setlists',
      'view-setlist': '/admin/setlists/view',
      library: '/admin/songs',
      'add-song': '/admin/songs/new',
      'chord-builder': '/admin/songs/new/chords',
      'edit-song': '/admin/songs',
    };
    window.location.assign(routes[pageID] || '/admin/songs');
  }

  const activeEntryIndex = entries.findIndex((entry) => entry.key === activeEntryKey);
  const activeEntry = entries[activeEntryIndex] || null;
  const searchResults = search.trim()
    ? entries.filter(({ category, song }) => `${song.title || ''} ${song.artist || ''} ${category.name || ''}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 8)
    : [];

  return (
    <div className={`stage-app-shell ${setlistID ? 'stage-app-shell--player' : ''}`}>
      {!setlistID && <Sidebar activePage="view-song" onNavigate={navigateWorkspace} onViewStage={() => window.location.assign('/admin/stage')} />}
      <main className={`view-stage ${oled ? 'view-stage--oled' : ''}`}>
        <header className="stage-toolbar">
          <div className="stage-toolbar__left">
            <button className="exit-stage" onClick={() => window.location.assign(setlistID ? '/admin/stage' : '/admin/setlists')} type="button">
              {setlistID ? '← All Setlists' : '← Setlist Builder'}
            </button>
            <h1>{selectedSetlist?.gigName || (setlistID ? 'Stage View' : 'Choose a Setlist')}</h1>
          </div>
          {selectedSetlist && (
            <div className="stage-controls">
              <div className="stage-song-search">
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
              <button className="stage-control" disabled={activeEntryIndex <= 0} onClick={() => jumpToEntry(entries[activeEntryIndex - 1])} type="button">← Previous</button>
              <button className="stage-control" disabled={activeEntryIndex < 0 || activeEntryIndex >= entries.length - 1} onClick={() => jumpToEntry(entries[activeEntryIndex + 1])} type="button">Next →</button>
              <div className="stage-mode">
                <button className={viewMode === 'both' ? 'selected' : ''} onClick={() => setViewMode('both')} type="button">CHORDS &amp; LYRICS</button>
                <button className={viewMode === 'vocalist' ? 'selected' : ''} onClick={() => setViewMode('vocalist')} type="button">VOCALIST</button>
              </div>
              <div className="font-control">
                <button onClick={() => setFontScale((value) => Math.max(.85, value - .1))} type="button">A-</button>
                <b>{Math.round(fontScale * 100)}%</b>
                <button onClick={() => setFontScale((value) => Math.min(1.5, value + .1))} type="button">A+</button>
              </div>
              <button className={autoScroll ? 'stage-control selected' : 'stage-control'} onClick={() => setAutoScroll((value) => !value)} type="button">{autoScroll ? 'Ⅱ Pause' : '▶ Auto Scroll'}</button>
              <button className="stage-control" onClick={() => setOled((value) => !value)} type="button">Low Glare</button>
            </div>
          )}
        </header>

        {!setlistID ? (
          <section className="stage-setlist-picker">
            {loading ? <p className="stage-empty-state">Loading setlists...</p> : loadError ? <p className="stage-empty-state" role="alert">{loadError}</p> : setlists.length === 0 ? (
              <p className="stage-empty-state">No saved setlists. Create one in Setlist Builder first.</p>
            ) : (
              <div className="stage-setlist-grid">
                {setlists.map((setlist) => (
                  <button className="stage-setlist-card" key={setlist.id} onClick={() => window.location.assign(`/admin/stage/${encodeURIComponent(setlist.id)}`)} type="button">
                    <strong>{setlist.gigName || 'Untitled setlist'}</strong>
                    <span>{(setlist.categories || []).length} categories · {(setlist.songIds || []).length} songs</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : loading ? (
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
                        <span className="stage-song-category">{entry.category.name} · {index + 1} / {entries.length}</span>
                        <h2>{entry.song.title}</h2>
                        <p>{entry.song.artist || 'Unknown artist'}</p>
                      </div>
                      <div className="stage-song-tools">
                        <span className="stage-song-scale">Scale <strong>{displayedKey}</strong></span>
                        <div className="stage-transpose-control">
                          <span>Transpose</span>
                          <button aria-label={`Transpose ${entry.song.title} down one semitone`} onClick={() => setTransposeByEntry((current) => ({ ...current, [entry.key]: transposeBy - 1 }))} type="button">−</button>
                          <output>{transposeBy > 0 ? `+${transposeBy}` : transposeBy}</output>
                          <button aria-label={`Transpose ${entry.song.title} up one semitone`} onClick={() => setTransposeByEntry((current) => ({ ...current, [entry.key]: transposeBy + 1 }))} type="button">+</button>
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
