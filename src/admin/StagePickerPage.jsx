// Stage View, first step: choose the setlist to open in the full-screen player.
import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { adminRequest } from '../api/adminClient';
import useAppNavigate from '../hooks/useAppNavigate';
import { countLabel } from '../utils/messages';

export function StagePickerPage() {
  const appNavigate = useAppNavigate();
  const [setlists, setSetlists] = useState(null);
  const [loadError, setLoadError] = useState('');

  function loadSetlists() {
    setLoadError('');
    setSetlists(null);
    adminRequest('/api/admin/setlists')
      .then(setSetlists)
      .catch((error) => setLoadError(error.message));
  }

  useEffect(loadSetlists, []);

  return (
    <div className="page stage-picker-page">
      <header className="page-header">
        <div>
          <h1>Stage View</h1>
          <p>Choose a setlist to open on stage.</p>
        </div>
      </header>
      {loadError ? (
        <div className="page-state" role="alert">
          <p>Could not load your setlists. {loadError}</p>
          <button onClick={loadSetlists} type="button">Try again</button>
        </div>
      ) : setlists === null ? (
        <p className="page-state" role="status">Loading setlists…</p>
      ) : setlists.length === 0 ? (
        <div className="page-state">
          <p>No saved setlists yet. Build one first, then open it here.</p>
          <button className="amber-button" onClick={() => appNavigate('/admin/setlists')} type="button">Open Setlist Builder</button>
        </div>
      ) : (
        <div className="stage-setlist-grid">
          {setlists.map((setlist) => (
            <button className="stage-setlist-card" key={setlist.id} onClick={() => appNavigate(`/admin/stage/${encodeURIComponent(setlist.id)}`)} type="button">
              <strong>{setlist.gigName || 'Untitled setlist'}</strong>
              <span>{countLabel((setlist.categories || []).length, 'category', 'categories')} · {countLabel((setlist.songIds || []).length, 'song', 'songs')}</span>
              <span className="stage-setlist-card__open">Open on stage <ChevronRight aria-hidden="true" size={16} strokeWidth={2} /></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
