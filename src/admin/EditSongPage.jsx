// Edit Lyrics: plain lyrics and ChordPro source for one song, with a stage preview.
import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { adminRequest } from '../api/adminClient';
import { getDiatonicChords, keyPrefersFlats, mergeLyricsEdit, stripChords, transposeContent, transposeKey } from '../utils/chordPro';
import { showNotice } from '../utils/noticeStore';
import { deleteWithUndo } from '../utils/deleteWithUndo';
import { insertAtSelection } from '../utils/textInsert';
import useUnsavedChangesGuard from '../hooks/useUnsavedChangesGuard';
import useAppNavigate from '../hooks/useAppNavigate';

export function EditSongPage() {
  const appNavigate = useAppNavigate();
  const [offset, setOffset] = useState(0);
  const location = useLocation();
  const [mode, setMode] = useState('lyrics');
  const [saved, setSaved] = useState(false);
  const [fontSize, setFontSize] = useState(1);
  const songId = location.pathname.split('/')[3];
  const [song, setSong] = useState(null);
  const [chordPro, setChordPro] = useState('');
  // What the server has, so the page knows when there is something to save.
  const [savedState, setSavedState] = useState(null);
  const [saving, setSaving] = useState(false);
  const editorRef = useRef(null);
  const isDirty = Boolean(song && savedState)
    && (chordPro !== savedState.content || (song.defaultKey || '') !== savedState.key);
  useUnsavedChangesGuard(isDirty);
  useEffect(() => {
    if (!songId) return;
    adminRequest(`/api/admin/songs/${songId}`)
      .then((loaded) => {
        // Editing normalizes line endings, so the baseline must too, or a
        // song saved with CRLF would count as changed after any keystroke.
        const content = (loaded.content || '').replace(/\r\n?/g, '\n');
        setSong(loaded);
        setChordPro(content);
        setSavedState({ content, key: loaded.defaultKey || '' });
      })
      .catch((error) => showNotice(`Could not load this song. ${error.message}`));
  }, [songId]);
  const chords = song?.defaultKey ? getDiatonicChords(song.defaultKey) : [];
  async function save() {
    if (!songId || !song || saving) return;
    // Record exactly what was sent: edits typed while the request is in
    // flight must still count as unsaved.
    const content = chordPro;
    const key = song.defaultKey || '';
    setSaving(true);
    try {
      await adminRequest(`/api/admin/songs/${songId}`, {
        method: 'PUT',
        body: JSON.stringify({ ...song, content, defaultKey: song.defaultKey }),
      });
      setSavedState({ content, key });
      setOffset(0);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (error) {
      showNotice(`Could not save the song. ${error.message}`);
    } finally {
      setSaving(false);
    }
  }
  function insertIntoEditor(text, options) {
    const editor = editorRef.current;
    if (!editor) return;
    const { value, cursor } = insertAtSelection(editor.value, editor.selectionStart, editor.selectionEnd, text, options);
    if (mode === 'lyrics') setChordPro((current) => mergeLyricsEdit(current, value));
    else setChordPro(value);
    window.requestAnimationFrame(() => {
      editor.focus();
      editor.setSelectionRange(cursor, cursor);
    });
  }
  function deleteSong(event) {
    if (!songId || !song) return;
    // Undo brings the song back, not edits that were never saved.
    if (isDirty && !window.confirm(`"${song.title}" has unsaved changes. Delete it anyway? Undo restores the song, not these changes.`)) return;
    const scheduled = deleteWithUndo({
      id: songId,
      message: `Deleted "${song.title}" from the library and every setlist.`,
      failure: `Could not delete "${song.title}".`,
      request: ({ keepalive } = {}) => adminRequest(`/api/admin/songs/${songId}`, { method: 'DELETE', keepalive }),
      focusUndo: event?.detail === 0,
    });
    // Back to the library, where the song is already hidden and Undo is
    // offered. Its unsaved edits go with it, so there is no leave prompt.
    if (scheduled) appNavigate('/admin/songs', { skipUnsavedCheck: true });
  }

  return (
    <div className="edit-song-page">
      <header className="edit-command-bar">
        <div className="edit-song-identity"><button aria-label="Back to Song Library" type="button" onClick={() => appNavigate('/admin/songs')}>←</button><div><h1 title={song?.title || undefined}>{song?.title || 'Loading song…'}</h1><p>{song?.artist || ''}{song?.defaultKey && <> &nbsp;•&nbsp; <b>Key: {song.defaultKey}</b></>}{song?.bpm ? <> &nbsp;•&nbsp; {song.bpm} BPM</> : ''}{song?.timeSignature ? <> &nbsp;•&nbsp; {song.timeSignature}</> : ''}</p></div></div>
        <div className="edit-header-actions"><div className="transpose"><button onClick={() => {
          const nextKey = transposeKey(song?.defaultKey || 'C', -1);
          setOffset((value) => value - 1);
          setChordPro((value) => transposeContent(value, -1, { preferFlats: keyPrefersFlats(nextKey) }));
          setSong((value) => value ? { ...value, defaultKey: nextKey } : value);
        }} type="button">-1</button><span>Key <b>{song?.defaultKey || '-'}{offset ? ` (${offset > 0 ? '+' : ''}${offset})` : ''}</b></span><button onClick={() => {
          const nextKey = transposeKey(song?.defaultKey || 'C', 1);
          setOffset((value) => value + 1);
          setChordPro((value) => transposeContent(value, 1, { preferFlats: keyPrefersFlats(nextKey) }));
          setSong((value) => value ? { ...value, defaultKey: nextKey } : value);
        }} type="button">+1</button></div><div className="mode-switch"><button className={mode === 'lyrics' ? 'selected' : ''} onClick={() => setMode('lyrics')} type="button">Edit Lyrics</button><button onClick={() => appNavigate(`/admin/songs/${songId}/edit/chords`)} type="button">⌖ Edit Chords</button><button className={mode === 'chordpro' ? 'selected' : ''} onClick={() => setMode('chordpro')} type="button">⌘ ChordPro</button></div><button className="delete-song" onClick={deleteSong} type="button">Delete Song</button><button className="save-song-button" disabled={!song || saving} onClick={save} type="button">{saving ? 'Saving…' : saved ? '✓ Saved' : 'Save'}</button></div>
      </header>
      <div className="edit-grid">
        <section className="edit-main">
          <section className="edit-palette"><div><span>♬ &nbsp; {song?.defaultKey ? `Chords in ${song.defaultKey}` : 'Chords'}</span><em>{mode === 'chordpro' ? 'Click a chord to insert it at the cursor' : 'Switch to ChordPro to insert chords, or use Edit Chords to place them on words'}</em></div><div className="edit-chord-buttons">{chords.map((chord) => <button disabled={mode !== 'chordpro'} key={chord} onClick={() => insertIntoEditor(`[${chord}]`)} type="button">{chord}</button>)}</div></section>
          <div className="marker-row"><span>Insert section:</span>{['Intro', 'Verse 1', 'Chorus', 'Verse 2', 'Guitar Solo', 'Outro'].map((marker) => <button key={marker} onClick={() => insertIntoEditor(`{${marker}}`, { ownLine: true })} type="button">{`{${marker}}`}</button>)}</div>
          {mode === 'lyrics' ? <section className="chordpro-editor"><div>Lyrics <span>Chords stay with their words as you edit</span></div><textarea aria-label="Lyrics" onChange={(event) => { const edited = event.target.value; setChordPro((current) => mergeLyricsEdit(current, edited)); }} ref={editorRef} value={stripChords(chordPro)} spellCheck="false" /></section> : <section className="chordpro-editor"><div>ChordPro source <span>{'Chords in [brackets], sections in {braces}'}</span></div><textarea aria-label="ChordPro source" onChange={(event) => setChordPro(event.target.value)} ref={editorRef} value={chordPro} spellCheck="false" /></section>}
        </section>
        <aside className="edit-preview"><div className="tablet-frame"><div className="tablet-status"><span>● STAGE PREVIEW</span></div><div className="tablet-screen" style={{ fontSize: `${fontSize}em` }}><div className="tablet-heading"><div><h2>{song?.title || 'Untitled song'}</h2><span>{song?.artist || ''}</span></div><div><b>{song?.defaultKey || ''}</b>{song?.bpm ? <small>{song.bpm} BPM</small> : null}</div></div><div className="tablet-content">{chordPro ? <pre>{chordPro}</pre> : <p>No chord chart content.</p>}</div></div></div><div className="preview-tools"><button onClick={() => setFontSize((value) => Math.min(1.2, value + .1))} type="button">A+</button><button onClick={() => setFontSize((value) => Math.max(.85, value - .1))} type="button">A−</button></div></aside>
      </div>
      <footer className="edit-footer"><span aria-live="polite">{!song ? '' : isDirty ? 'Unsaved changes' : 'All changes saved'}</span><div><button className="save-song-button" disabled={!song || saving} onClick={save} type="button">{saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Song'}</button></div></footer>
    </div>
  );
}
