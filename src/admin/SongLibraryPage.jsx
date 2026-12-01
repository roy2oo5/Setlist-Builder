// Song Library: every song in the band, with search, filters and row actions.
import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { adminRequest } from '../api/adminClient';
import useAppNavigate from '../hooks/useAppNavigate';
import { deleteWithUndo } from '../utils/deleteWithUndo';
import { undoableActions } from '../utils/undoableActions';

function toLibraryRow(song) {
  return {
    id: song.id,
    title: song.title || '',
    artist: song.artist || '',
    key: song.defaultKey || '',
    bpm: Number(song.bpm) || 0,
    meter: song.timeSignature || '',
  };
}

export function SongLibraryPage({ onAddSong }) {
  const appNavigate = useAppNavigate();
  const [query, setQuery] = useState('');
  const [tempo, setTempo] = useState('any');
  // null until the first load finishes, so the page never claims the
  // library is empty while it is still loading.
  const [songs, setSongs] = useState(null);
  const [loadError, setLoadError] = useState('');
  // Songs being deleted (still undoable) or already deleted this session.
  const hiddenIds = useSyncExternalStore(undoableActions.subscribe, undoableActions.getSnapshot);
  const loadSongs = useCallback(() => {
    setLoadError('');
    adminRequest('/api/admin/songs?view=summary')
      .then((items) => setSongs((items || []).map(toLibraryRow)))
      .catch((error) => {
        setLoadError(error.message);
        setSongs((current) => current || []);
      });
  }, []);
  useEffect(() => { loadSongs(); }, [loadSongs]);
  const visibleSongs = (songs || []).filter((song) => !hiddenIds.includes(song.id));
  const songCount = visibleSongs.length;
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredSongs = visibleSongs.filter((song) => {
    const matchesQuery = normalizedQuery === '' ||
      `${song.title || ''} ${song.artist || ''}`.toLocaleLowerCase().includes(normalizedQuery);
    const matchesTempo = tempo === 'any' ||
      (tempo === 'slow' && song.bpm > 0 && song.bpm < 80) ||
      (tempo === 'mid' && song.bpm >= 80 && song.bpm <= 120) ||
      (tempo === 'upbeat' && song.bpm > 120);
    return matchesQuery && matchesTempo;
  });

  function resetFilters() {
    setQuery('');
    setTempo('any');
  }

  return (
    <div className="page library-page">
      <header className="page-header">
        <div><h1>Song Library</h1><p>{songs === null ? 'Loading songs…' : `${songCount} ${songCount === 1 ? 'song' : 'songs'} in the library`}</p></div>
        <div className="page-header__actions"><button className="amber-button" onClick={onAddSong} type="button"><Plus aria-hidden="true" size={18} strokeWidth={2} />Add New Song</button></div>
      </header>
      <div className="library-filter-panel">
        <div className="library-search-row"><input aria-label="Search song library" onChange={(event) => setQuery(event.target.value)} placeholder="Search songs by title or artist" value={query} /><div className="filter-controls"><select aria-label="Filter by tempo" onChange={(event) => setTempo(event.target.value)} value={tempo}><option value="any">Tempo: Any Tempo</option><option value="slow">Slow (&lt;80 BPM)</option><option value="mid">Mid (80-120 BPM)</option><option value="upbeat">Upbeat (120+ BPM)</option></select><button aria-label="Reset filters" onClick={resetFilters} title="Reset filters" type="button"><RotateCcw aria-hidden="true" size={18} strokeWidth={1.75} /></button></div></div>
      </div>
      <div className="library-table-wrap">
        <table className="library-table"><thead><tr><th>#</th><th>Song Title</th><th>Artist</th><th>Key</th><th>Tempo &amp; Meter</th><th>Actions</th></tr></thead><tbody>
          {filteredSongs.map((song, index) => <tr key={song.id || song.title}><td className="row-number">{String(index + 1).padStart(2, '0')}</td><td><div className="song-name"><span><strong>{song.title}</strong></span></div></td><td>{song.artist}</td><td>{song.key ? <b className="key-badge">{song.key}</b> : 'No key'}</td><td><span className="tempo-value">{song.bpm ? `${song.bpm} BPM` : 'No tempo'}</span>{song.meter ? <><em> • </em>{song.meter}</> : null}</td><td><div className="row-actions"><button aria-label={`Edit Chords for ${song.title}`} className="deck-action" onClick={() => appNavigate(`/admin/songs/${song.id}/edit/chords`)} type="button">Edit Chords</button><button aria-label={`Edit Lyrics for ${song.title}`} className="deck-action" onClick={() => appNavigate(`/admin/songs/${song.id}/edit/lyrics`)} type="button">Edit Lyrics</button><button aria-label={`Delete Song ${song.title}`} className="deck-action deck-action--delete" onClick={(event) => deleteWithUndo({
            id: song.id,
            message: `Deleted "${song.title}" from the library and every setlist.`,
            failure: `Could not delete "${song.title}".`,
            request: ({ keepalive } = {}) => adminRequest(`/api/admin/songs/${song.id}`, { method: 'DELETE', keepalive }),
            // A click from the keyboard (detail 0) moves focus to Undo.
            focusUndo: event.detail === 0,
          })} type="button">Delete Song</button></div></td></tr>)}
        </tbody></table>
        {loadError ? (
          <div className="library-empty" role="alert">Could not load the song library. {loadError} <button onClick={loadSongs} type="button">Try again</button></div>
        ) : songs === null ? (
          <div className="library-empty">Loading songs…</div>
        ) : filteredSongs.length === 0 && (
          <div className="library-empty">{songCount === 0 ? 'No songs in the library yet.' : 'No songs match the selected filters.'}</div>
        )}
      </div>
    </div>
  );
}
