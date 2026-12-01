// Song Library: every song in the band, with search, filters and row actions.
import React, { useEffect, useState } from 'react';
import { adminRequest } from '../api/adminClient';
import { showNotice } from '../utils/noticeStore';
import useAppNavigate from '../hooks/useAppNavigate';

export function SongLibraryPage({ onAddSong }) {
  const appNavigate = useAppNavigate();
  const [query, setQuery] = useState('');
  const [tempo, setTempo] = useState('any');
  const [songs, setSongs] = useState([]);
  useEffect(() => {
    adminRequest('/api/admin/songs?view=summary')
      .then((items) => setSongs((items || []).map((song) => ({
        id: song.id,
        title: song.title || '',
        subtitle: '',
        artist: song.artist || '',
        key: song.defaultKey || '',
        bpm: Number(song.bpm) || 0,
        meter: song.timeSignature || '',
        status: '',
        synced: '',
        by: '',
      }))))
      .catch((error) => console.error(error.message));
  }, []);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filteredSongs = songs.filter((song) => {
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
    <div className="library-page">
      <div className="library-heading">
        <div><h1>Band Song Library</h1><p>{songs.length} songs in the library</p></div>
        <div className="library-actions"><button className="amber-button" onClick={onAddSong} type="button">+ &nbsp; Add New Song</button></div>
      </div>
      <div className="library-filter-panel">
        <div className="library-search-row"><input aria-label="Search song library" onChange={(event) => setQuery(event.target.value)} placeholder="⌕  Search songs by title or artist..." value={query} /><div className="filter-controls"><select aria-label="Filter by tempo" onChange={(event) => setTempo(event.target.value)} value={tempo}><option value="any">Tempo: Any Tempo</option><option value="slow">Slow (&lt;80 BPM)</option><option value="mid">Mid (80-120 BPM)</option><option value="upbeat">Upbeat (120+ BPM)</option></select><button aria-label="Reset filters" onClick={resetFilters} type="button">⟲</button></div></div>
      </div>
      <div className="library-table-wrap">
        <table className="library-table"><thead><tr><th>#</th><th>Song Title</th><th>Artist</th><th>Key</th><th>Tempo &amp; Meter</th><th>Actions</th></tr></thead><tbody>
          {filteredSongs.map((song, index) => <tr key={song.id || song.title}><td className="row-number">{String(index + 1).padStart(2, '0')}</td><td><div className="song-name"><span><strong>{song.title}</strong></span></div></td><td>{song.artist}</td><td>{song.key ? <b className="key-badge">{song.key}</b> : 'No key'}</td><td><span className="tempo-value">{song.bpm ? `${song.bpm} BPM` : 'No tempo'}</span>{song.meter ? <><em> • </em>{song.meter}</> : null}</td><td><div className="row-actions"><button className="deck-action" onClick={() => appNavigate(`/admin/songs/${song.id}/edit/chords`)} type="button">Edit Chords</button><button className="deck-action" onClick={() => appNavigate(`/admin/songs/${song.id}/edit/lyrics`)} type="button">Edit Lyrics</button><button className="deck-action deck-action--delete" title="Delete song" onClick={async () => {
            if (!window.confirm(`Delete ${song.title}?`)) return;
            try {
              await adminRequest(`/api/admin/songs/${song.id}`, { method: 'DELETE' });
              setSongs((value) => value.filter((item) => item.id !== song.id));
            } catch (error) { showNotice(`Could not delete "${song.title}". ${error.message}`); }
          }} type="button">Delete Song</button></div></td></tr>)}
        </tbody></table>
        {filteredSongs.length === 0 && <div className="library-empty">{songs.length === 0 ? 'No songs in the library yet.' : 'No songs match the selected filters.'}</div>}
      </div>
    </div>
  );
}
