// View Setlist: saved setlists, PDF and gig pack export.
import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { adminRequest } from '../api/adminClient';
import { parseChordProLine } from '../utils/chordPro';
import { createGigPack, downloadGigPack } from '../utils/gigPack';
import { showNotice } from '../utils/noticeStore';
import useAppNavigate from '../hooks/useAppNavigate';

export function PrintSongLyrics({ content }) {
  const lines = (content || '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').split('\n');
  return (
    <div className="print-song-lyrics">
      {lines.map((line, lineIndex) => {
        const section = /^\{([^{}]+)\}$/.exec(line.trim());
        if (section) return <h4 key={lineIndex}>{section[1]}</h4>;
        if (!line.trim()) return <div aria-hidden="true" className="print-chord-line print-chord-line--blank" key={lineIndex} />;
        const segments = [];
        let pendingChords = [];
        parseChordProLine(line).forEach((token) => {
          if (token.chord) {
            pendingChords.push(token.chord);
          } else if (token.lyric) {
            segments.push({ chord: pendingChords.join(' '), lyric: token.lyric });
            pendingChords = [];
          }
        });
        if (pendingChords.length) segments.push({ chord: pendingChords.join(' '), lyric: '' });
        if (segments.length === 0) segments.push({ chord: '', lyric: '\u00a0' });
        return (
          <div className="print-chord-line" key={lineIndex}>
            {segments.map((segment, segmentIndex) => (
              <span className="print-chord-token" key={segmentIndex}>
                <span className="print-chord-label">{segment.chord || '\u00a0'}</span>
                <span className="print-lyric-text">{segment.lyric}</span>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
export function ViewSetlistPage() {
  const appNavigate = useAppNavigate();
  const location = useLocation();
  const [setlists, setSetlists] = useState([]);
  const [songs, setSongs] = useState([]);
  const [selectedID, setSelectedID] = useState('');
  const [search, setSearch] = useState('');
  const requestedSetlistID = new URLSearchParams(location.search).get('selected');

  useEffect(() => {
    Promise.all([adminRequest('/api/admin/setlists'), adminRequest('/api/admin/songs')])
      .then(([loadedSetlists, loadedSongs]) => {
        setSetlists(loadedSetlists);
        setSongs(loadedSongs);
        const selected = loadedSetlists.find((setlist) => setlist.id === requestedSetlistID) || loadedSetlists[0];
        setSelectedID(selected?.id || '');
      })
      .catch((error) => showNotice(`Could not load your setlists. ${error.message}`));
  }, [requestedSetlistID]);

  const normalizedSearch = search.trim().toLowerCase();
  const visibleSetlists = setlists.filter((setlist) =>
    !normalizedSearch || (setlist.gigName || '').toLowerCase().includes(normalizedSearch)
  );
  const selected = setlists.find((setlist) => setlist.id === selectedID) || null;
  const songsById = new Map(songs.map((song) => [song.id, song]));

  function exportSetlistPDF() {
    if (!selected) return;
    const previousTitle = document.title;
    document.title = `${selected.gigName || 'Setlist'} - Setlist`;
    window.addEventListener('afterprint', () => {
      document.title = previousTitle;
    }, { once: true });
    window.print();
  }

  function exportGigPack() {
    if (!selected) return;
    let pack;
    try {
      pack = createGigPack(selected, songs);
    } catch (error) {
      showNotice(`Could not build the gig pack. ${error.message}`);
      return;
    }
    downloadGigPack(pack);
  }

  return (
    <div className="view-setlist-page">
      <header className="view-setlist-heading">
        <div>
          <h1>View Setlist</h1>
          <p>{setlists.length} saved setlist{setlists.length === 1 ? '' : 's'}</p>
        </div>
      </header>

      <div className="view-setlist-layout">
        <aside className="saved-setlists">
          <input
            aria-label="Search setlists"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search setlists"
            value={search}
          />
          {visibleSetlists.length === 0 ? (
            <p className="library-empty">No setlists found.</p>
          ) : visibleSetlists.map((setlist) => (
            <button
              className={selectedID === setlist.id ? 'saved-setlist saved-setlist--active' : 'saved-setlist'}
              key={setlist.id}
              onClick={() => setSelectedID(setlist.id)}
              type="button"
            >
              <strong>{setlist.gigName || 'Untitled setlist'}</strong>
              <span>{(setlist.categories || []).length} categories • {(setlist.songIds || []).length} songs</span>
            </button>
          ))}
        </aside>

        <section className="saved-setlist-detail">
          {!selected ? (
            <div className="category-empty">Select a setlist to view it.</div>
          ) : (
            <>
              <header className="saved-setlist-detail__heading">
                <h2>{selected.gigName || 'Untitled setlist'}</h2>
                <div className="saved-setlist-detail__actions">
                  <button className="view-setlist-export" onClick={exportSetlistPDF} type="button">Export PDF</button>
                  <button className="view-setlist-export" onClick={exportGigPack} type="button">Export Gig Pack (.json)</button>
                  <button
                    className="view-setlist-edit"
                    onClick={() => appNavigate(`/admin/setlists?edit=${encodeURIComponent(selected.id)}`)}
                    type="button"
                  >
                    Edit Setlist
                  </button>
                </div>
              </header>
              {(selected.categories || []).length === 0 ? (
                <div className="category-empty">This setlist has no categories.</div>
              ) : (selected.categories || []).map((category) => (
                <section className="view-setlist-category" key={category.id}>
                  <h3>{category.name}</h3>
                  {(category.songIds || []).length === 0 ? (
                    <p className="view-setlist-empty">No songs in this category.</p>
                  ) : (
                    <div className="view-setlist-songs">
                      {(category.songIds || []).map((songID, index) => {
                        const song = songsById.get(songID);
                        if (!song) return null;
                        return (
                          <article className="view-setlist-print-song" key={`${category.id}-${songID}-${index}`}>
                            <div className="view-setlist-song">
                              <b>{String(index + 1).padStart(2, '0')}</b>
                              <strong>{song.title}</strong>
                              <span>{song.artist || 'Unknown artist'}</span>
                              <span>{song.defaultKey || 'No key'}</span>
                            </div>
                            <PrintSongLyrics content={song.content} />
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              ))}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
