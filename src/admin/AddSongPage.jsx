// Add Song: title, artist, key, tempo and lyrics for a new song.
import React, { useState } from 'react';
import { adminRequest } from '../api/adminClient';
import { showNotice } from '../utils/noticeStore';
import useAppNavigate from '../hooks/useAppNavigate';

export function AddSongPage() {
  const appNavigate = useAppNavigate();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [bpm, setBpm] = useState('');
  const [timeSignature, setTimeSignature] = useState('4/4');
  const [lyrics, setLyrics] = useState('');
  const [fetching, setFetching] = useState(false);
  const [fetchMessage, setFetchMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function fetchLyrics() {
    if (!title.trim() || !artist.trim()) {
      setFetchMessage('Enter both the song title and artist to fetch lyrics.');
      return;
    }

    setFetching(true);
    setFetchMessage('');
    const query = new URLSearchParams({
      artist_name: artist.trim(),
      track_name: title.trim(),
    });
    const providers = [
      {
        name: 'LRCLIB',
        fetch: async () => {
          const response = await fetch(`https://lrclib.net/api/get?${query}`);
          if (response.status === 404) return '';
          if (!response.ok) throw new Error(`LRCLIB request failed (${response.status}).`);
          const result = await response.json();
          return result.plainLyrics || '';
        },
      },
      {
        name: 'Lyrics.ovh',
        fetch: async () => {
          const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist.trim())}/${encodeURIComponent(title.trim())}`;
          const response = await fetch(url);
          if (response.status === 404) return '';
          if (!response.ok) throw new Error(`Lyrics.ovh request failed (${response.status}).`);
          const result = await response.json();
          return result.lyrics || '';
        },
      },
    ];
    const providerErrors = [];
    try {
      for (const provider of providers) {
        try {
          const fetchedLyrics = await provider.fetch();
          if (fetchedLyrics.trim()) {
            setLyrics(fetchedLyrics.replace(/\r\n/g, '\n'));
            setFetchMessage(`Lyrics fetched from ${provider.name}. Review them before saving.`);
            return;
          }
        } catch (requestError) {
          providerErrors.push(requestError);
        }
      }
      setFetchMessage(providerErrors.length
        ? 'Lyrics sources could not be reached. Try again later or enter the lyrics manually.'
        : 'No lyrics were returned by the connected providers. You can enter the lyrics manually below.');
    } finally {
      setFetching(false);
    }
  }

  function insertSection(section) {
    setLyrics((value) => `${value}\n\n{${section}}\n`);
  }

  async function saveSong() {
    if (!title.trim()) {
      showNotice('Add a song title before saving.');
      return;
    }
    setSaving(true);
    try {
      await adminRequest('/api/admin/songs', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          artist: artist.trim(),
          defaultKey: '',
          bpm: bpm ? Number(bpm) : 0,
          timeSignature: timeSignature,
          content: lyrics,
        }),
      });
      setTitle('');
      setArtist('');
      setBpm('');
      setTimeSignature('4/4');
      setLyrics('');
      appNavigate('/admin/songs');
    } catch (error) {
      showNotice(`Could not save the song. ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="song-page">
      <div className="song-banner">
        <div><h1>Add New Song</h1><p>Enter the song details and save it to the library.</p></div>
      </div>

      <div className="song-workspace">
        <section className="fetch-panel">
          <div className="section-title"><h2>ϟ &nbsp; Fetch Lyrics</h2></div>
          <div className="fetch-fields">
            <label>SONG TITLE<input onChange={(event) => setTitle(event.target.value)} placeholder="Song title" value={title} /></label>
            <label>ARTIST / BAND NAME<input onChange={(event) => setArtist(event.target.value)} placeholder="Artist or band" value={artist} /></label>
            <button className="amber-button" disabled={fetching} onClick={fetchLyrics} type="button">{fetching ? 'Fetching...' : 'ϟ  Fetch Plain Lyrics'}</button>
          </div>
          {fetchMessage && <p className="fetch-message" role="status">{fetchMessage}</p>}
        </section>

        <section className="metadata-section">
          <div className="section-title section-title--plain"><h2>⌁ &nbsp; Song Details</h2></div>
          <div className="metadata-grid">
            <label className="field-card">TEMPO (BPM, OPTIONAL)<input max="260" min="30" onChange={(event) => setBpm(event.target.value)} type="number" value={bpm} /></label>
            <div className="field-card"><span>TIME SIGNATURE</span><div className="time-pills">{['4/4', '3/4', '6/8', '12/8'].map((item) => <button className={timeSignature === item ? 'selected' : ''} key={item} onClick={() => setTimeSignature(item)} type="button">{item}</button>)}</div></div>
          </div>
        </section>

        <section className="lyrics-section">
          <div className="lyrics-heading"><div><h2>Raw Song Lyrics (Plain Text)</h2><p>Double line breaks create stanzas. Chord symbols will be attached in the next step.</p></div><div className="section-buttons"><button onClick={() => insertSection('Verse')} type="button">+ {'{Verse}'}</button><button onClick={() => insertSection('Chorus')} type="button">+ {'{Chorus}'}</button><button onClick={() => insertSection('Bridge')} type="button">+ {'{Bridge}'}</button></div></div>
          <textarea onChange={(event) => setLyrics(event.target.value)} value={lyrics} />
          <div className="lyrics-meta"><span>{lyrics.trim().split(/\s+/).filter(Boolean).length} words</span></div>
        </section>

      </div>
      <div className="song-actions"><button className="amber-button" disabled={saving} onClick={saveSong} type="button">{saving ? 'Saving...' : 'Save Song'}</button></div>
    </div>
  );
}
