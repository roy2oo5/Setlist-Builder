// Edit Chords: attach chords to lyric words and chord boxes, then save as ChordPro.
import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { undoableActions } from '../utils/undoableActions';
import { adminRequest } from '../api/adminClient';
import { keyPrefersFlats, transposeChord, transposeKey } from '../utils/chordPro';
import { parseChordEditorContent, serializeChordEditorContent } from '../utils/chordEditorContent';
import { showNotice } from '../utils/noticeStore';
import useUnsavedChangesGuard from '../hooks/useUnsavedChangesGuard';
import useAppNavigate from '../hooks/useAppNavigate';

export function ChordBuilderPage({ editSongId = '' }) {
  const hiddenIds = useSyncExternalStore(undoableActions.subscribe, undoableActions.getSnapshot);
  const appNavigate = useAppNavigate();
  const [activeChord, setActiveChord] = useState('');
  const [customChord, setCustomChord] = useState('');
  const [customChords, setCustomChords] = useState([]);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState(0);
  const [saved, setSaved] = useState(false);
  const [attached, setAttached] = useState({});
  const [songs, setSongs] = useState([]);
  const [songQuery, setSongQuery] = useState('');
  const [selectedSong, setSelectedSong] = useState(null);
  const [draft, setDraft] = useState(null);
  const [scales, setScales] = useState([]);
  const [selectedScale, setSelectedScale] = useState('');
  const [editorLines, setEditorLines] = useState([]);
  const [activeLineIndex, setActiveLineIndex] = useState(-1);
  const [draggingChordBox, setDraggingChordBox] = useState(false);
  const [activeDropTarget, setActiveDropTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [savedPayload, setSavedPayload] = useState(null);

  const scaleOptionValue = (entry) => `${entry.scale}::${entry.type}`;

  function selectSong(song, availableScales = scales) {
    setSelectedSong(song);
    setDraft({ ...song });
    const root = /^([A-G](?:#|b)?)/i.exec(song.defaultKey || '')?.[1];
    const minor = /m(?!aj)|minor/i.test((song.defaultKey || '').slice(root?.length || 0));
    const matchingScale = availableScales.find((entry) => (
      entry.scale === root && entry.type.toLowerCase() === (minor ? 'minor' : 'major')
    ));
    setSelectedScale(matchingScale ? scaleOptionValue(matchingScale) : '');
    setOffset(0);
    const parsedContent = parseChordEditorContent(song.content || '');
    setEditorLines(parsedContent.lines);
    setAttached(parsedContent.attached);
    setActiveLineIndex(-1);
    setSavedPayload(null);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([adminRequest('/api/admin/songs'), adminRequest('/api/admin/scales')])
      .then(([loadedSongs, loadedScales]) => {
        if (cancelled) return;
        setSongs(loadedSongs);
        setScales(loadedScales);
        if (editSongId) {
          const song = loadedSongs.find((item) => item.id === editSongId);
          if (!song) {
            showNotice('This song could not be found. It may have been deleted.');
            return;
          }
          selectSong(song, loadedScales);
        }
      })
      .catch((error) => {
        if (!cancelled) showNotice(`Could not load your songs. ${error.message}`);
      });
    return () => { cancelled = true; };
  }, [editSongId]);

  // Songs being deleted (still undoable) are not offered.
  const filteredSongs = songs.filter((song) => !hiddenIds.includes(song.id) &&
    `${song.title || ''} ${song.artist || ''}`.toLowerCase().includes(songQuery.toLowerCase())
  );
  const scaleEntry = scales.find((entry) => scaleOptionValue(entry) === selectedScale);
  const scalePalette = scaleEntry
    ? [...new Map([
        ...scaleEntry.chords.map((chord) => [chord.triad, chord.triad]),
        ...scaleEntry.chords.map((chord) => [chord.seventh, chord.seventh]),
      ]).values()]
    : [];
  const palette = [...scalePalette, ...customChords];
  const lines = editorLines;

  // Everything saveSong sends. Comparing it with the last saved copy is the
  // unsaved-changes check, so view state (zoom, the selected chord) never
  // counts as a change.
  function buildSongPayload() {
    const currentRoot = /^([A-G](?:#|b)?)/.exec(draft.defaultKey || '')?.[1];
    const currentMinor = /m(?!aj)|minor/i.test((draft.defaultKey || '').slice(currentRoot?.length || 0));
    const sameScale = scaleEntry
      && scaleEntry.scale === currentRoot
      && (scaleEntry.type.toLowerCase() === 'minor') === currentMinor;
    const selectedKey = scaleEntry && !sameScale
      ? `${scaleEntry.scale}${scaleEntry.type.toLowerCase() === 'minor' ? 'm' : ''}`
      : draft.defaultKey;
    return {
      title: draft.title,
      artist: draft.artist,
      defaultKey: selectedKey,
      bpm: draft.bpm,
      timeSignature: draft.timeSignature,
      content: serializeChordEditorContent(lines, attached),
    };
  }
  // Serializing on every drag frame is wasted work; only these inputs change it.
  const currentPayload = useMemo(
    () => (draft ? JSON.stringify(buildSongPayload()) : ''),
    // buildSongPayload reads exactly these values.
    [draft, lines, attached, scaleEntry],
  );
  useEffect(() => {
    // Take the baseline on the first render after a song is selected.
    if (draft && savedPayload === null) setSavedPayload(currentPayload);
  }, [draft, currentPayload, savedPayload]);
  const isDirty = savedPayload !== null && currentPayload !== savedPayload;
  useUnsavedChangesGuard(isDirty);

  function insertChordBoxAt(lineIndex, wordIndex) {
    setEditorLines((current) => current.map((line, index) => {
      if (index !== lineIndex || line.type !== 'lyrics') return line;
      const chordBoxes = [...(line.chordBoxes || []), { position: wordIndex, chords: [''] }]
        .sort((left, right) => left.position - right.position);
      return { ...line, chordBoxes };
    }));
    setActiveLineIndex(lineIndex);
  }

  function addChordBoxLine() {
    const activeLine = editorLines[activeLineIndex];
    const lineIndex = activeLine?.type === 'lyrics'
      ? activeLineIndex
      : editorLines.reduce((lastIndex, line, index) => line.type === 'lyrics' ? index : lastIndex, -1);
    if (lineIndex >= 0) {
      insertChordBoxAt(lineIndex, editorLines[lineIndex].words.length);
    } else {
      setEditorLines((current) => [...current, { type: 'chords', section: '', words: [], chords: [''] }]);
    }
  }

  function getChordBoxDropTarget(event) {
    const lyricLines = Array.from(event.currentTarget.querySelectorAll('[data-editor-type="lyrics"]'));
    if (lyricLines.length === 0) return null;
    const targetLine = lyricLines.reduce((nearest, line) => {
      const bounds = line.getBoundingClientRect();
      const distance = event.clientY < bounds.top
        ? bounds.top - event.clientY
        : event.clientY > bounds.bottom ? event.clientY - bounds.bottom : 0;
      return !nearest || distance < nearest.distance ? { line, distance } : nearest;
    }, null)?.line;
    if (!targetLine) return null;

    const words = Array.from(targetLine.querySelectorAll('[data-editor-word-index]'))
      .map((word) => {
        const bounds = word.getBoundingClientRect();
        return {
          index: Number(word.dataset.editorWordIndex),
          bounds,
          verticalDistance: event.clientY < bounds.top
            ? bounds.top - event.clientY
            : event.clientY > bounds.bottom ? event.clientY - bounds.bottom : 0,
        };
      });
    if (words.length === 0) return { lineIndex: Number(targetLine.dataset.editorLine), wordIndex: 0 };

    const nearestWord = words.reduce((nearest, word) => (
      word.verticalDistance < nearest.verticalDistance ? word : nearest
    ));
    const rowWords = words
      .filter((word) => Math.abs(word.bounds.bottom - nearestWord.bounds.bottom) <= 2)
      .sort((left, right) => left.bounds.left - right.bounds.left);
    const centers = rowWords.map((word) => (word.bounds.left + word.bounds.right) / 2);
    let wordIndex = rowWords[0].index;
    if (event.clientX >= centers[0]) {
      wordIndex = rowWords[rowWords.length - 1].index + 1;
      for (let index = 0; index < rowWords.length - 1; index += 1) {
        if (event.clientX < (centers[index] + centers[index + 1]) / 2) {
          wordIndex = rowWords[index].index + 1;
          break;
        }
      }
    }
    return { lineIndex: Number(targetLine.dataset.editorLine), wordIndex };
  }

  function appendChordOnlyLine() {
    setEditorLines((current) => [...current, { type: 'chords', section: '', words: [], chords: [''] }]);
  }

  function handleChordBoxDragOver(event) {
    if (!draggingChordBox) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    const target = getChordBoxDropTarget(event);
    setActiveDropTarget((current) => (
      current?.lineIndex === target?.lineIndex && current?.wordIndex === target?.wordIndex
        ? current
        : target
    ));
  }

  function handleChordBoxDrop(event) {
    if (!draggingChordBox || event.dataTransfer.getData('text/plain') !== 'setlist-chord-box') return;
    event.preventDefault();
    const target = getChordBoxDropTarget(event);
    if (target) insertChordBoxAt(target.lineIndex, target.wordIndex);
    else appendChordOnlyLine();
    setDraggingChordBox(false);
    setActiveDropTarget(null);
  }

  function updateChordBox(lineIndex, boxIndex) {
    if (!activeChord) return;
    setEditorLines((current) => current.map((line, index) => {
      if (index !== lineIndex) return line;
      const chordBoxes = line.chordBoxes.map((box, currentBoxIndex) => {
        if (currentBoxIndex !== boxIndex) return box;
        return { ...box, chords: [box.chords[0] === activeChord ? '' : activeChord] };
      });
      return { ...line, chordBoxes };
    }));
  }

  function updateLegacyChordBox(lineIndex, boxIndex) {
    if (!activeChord) return;
    setEditorLines((current) => current.map((line, index) => {
      if (index !== lineIndex) return line;
      const chords = [...line.chords];
      chords[boxIndex] = chords[boxIndex] === activeChord ? '' : activeChord;
      return { ...line, chords };
    }));
  }

  function removeLegacyChordBox(lineIndex, boxIndex) {
    if (editorLines[lineIndex]?.chords.length === 1) {
      removeChordBoxLine(lineIndex);
      return;
    }
    setEditorLines((current) => current.map((line, index) => (
      index === lineIndex
        ? { ...line, chords: line.chords.filter((_, currentIndex) => currentIndex !== boxIndex) }
        : line
    )));
  }

  function removeInlineChordBox(lineIndex, boxIndex) {
    setEditorLines((current) => current.map((line, index) => (
      index === lineIndex
        ? { ...line, chordBoxes: line.chordBoxes.filter((_, currentIndex) => currentIndex !== boxIndex) }
        : line
    )));
  }

  function removeChordBoxLine(lineIndex) {
    setEditorLines((current) => current.filter((_, index) => index !== lineIndex));
    setAttached((current) => Object.entries(current).reduce((next, [tokenId, chord]) => {
      const [currentLine, wordIndex] = tokenId.split(':').map(Number);
      if (currentLine < lineIndex) next[tokenId] = chord;
      else if (currentLine > lineIndex) next[`${currentLine - 1}:${wordIndex}`] = chord;
      return next;
    }, {}));
    setActiveLineIndex((current) => (
      current === lineIndex ? -1 : current > lineIndex ? current - 1 : current
    ));
  }

  function addChord(event) {
    event.preventDefault();
    const value = customChord.trim();
    if (!value) return;
    setCustomChords((current) => [...current, value]);
    setActiveChord(value);
    setCustomChord('');
  }

  function transposeEditor(semitones) {
    const currentKey = scaleEntry
      ? `${scaleEntry.scale}${scaleEntry.type.toLowerCase() === 'minor' ? 'm' : ''}`
      : draft?.defaultKey || 'C';
    // Spell the new key the way the scales catalog does (Bb, Eb, Ab) and
    // spell every chord to match it.
    const nextKey = /^[A-G][#b]?m?$/.test(currentKey)
      ? transposeKey(currentKey, semitones)
      : transposeChord(currentKey, semitones);
    const spelling = { preferFlats: keyPrefersFlats(nextKey) };
    const shift = (chord) => transposeChord(chord, semitones, spelling);
    setOffset((current) => current + semitones);
    setAttached((current) => Object.fromEntries(
      Object.entries(current).map(([tokenId, chord]) => [tokenId, shift(chord)])
    ));
    setCustomChords((current) => current.map(shift));
    setActiveChord((current) => current ? shift(current) : '');
    // Chord boxes and chord-only lines live in editorLines; transposing only
    // the attached chords saved songs with a mix of old and new keys.
    setEditorLines((current) => current.map((line) => ({
      ...line,
      ...(line.chordBoxes ? { chordBoxes: line.chordBoxes.map((box) => ({ ...box, chords: box.chords.map(shift) })) } : {}),
      ...(line.chords ? { chords: line.chords.map(shift) } : {}),
    })));
    setDraft((current) => current ? { ...current, defaultKey: nextKey } : current);
    if (scaleEntry) {
      const nextRoot = /^([A-G](?:#|b)?)/.exec(nextKey)?.[1];
      const nextScale = scales.find((entry) => entry.scale === nextRoot && entry.type === scaleEntry.type);
      setSelectedScale(nextScale ? scaleOptionValue(nextScale) : '');
    }
  }

  async function saveSong() {
    if (!selectedSong || !draft || saving) return;
    // The exact body sent becomes the new baseline, so edits made while the
    // request is in flight still count as unsaved.
    const body = JSON.stringify(buildSongPayload());
    setSaving(true);
    try {
      await adminRequest(`/api/admin/songs/${selectedSong.id}`, { method: 'PUT', body });
      setSavedPayload(body);
      setSaved(true);
      if (editSongId) {
        window.setTimeout(() => setSaved(false), 1800);
      } else {
        sessionStorage.removeItem('band_song_draft');
        window.setTimeout(() => appNavigate('/admin/songs'), 500);
      }
    } catch (error) {
      showNotice(`Could not save the song. ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    !draft ? (
      <div className="page chord-picker-page">
        <header className="page-header">
          <div>
            <h1>Chord Builder</h1>
            <p>Select a saved song to open the chord editor.</p>
          </div>
        </header>
        <div className="chord-picker-search">
          <input
            aria-label="Search songs"
            onChange={(event) => setSongQuery(event.target.value)}
            placeholder="Search by title or artist"
            value={songQuery}
          />
        </div>
        <div className="chord-picker-list">
          {filteredSongs.length === 0 ? (
            <p className="library-empty">{songs.length === 0 ? 'No songs in the library.' : 'No matching songs.'}</p>
          ) : filteredSongs.map((song) => (
            <button className="chord-picker-song" key={song.id} onClick={() => selectSong(song)} type="button">
              <span>
                <strong>{song.title}</strong>
                <small>{song.artist || 'Unknown artist'}{song.defaultKey ? ` • ${song.defaultKey}` : ''}{song.bpm ? ` • ${song.bpm} BPM` : ''}</small>
              </span>
              <span>Open Editor →</span>
            </button>
          ))}
        </div>
      </div>
    ) : (
    <div className="page chord-page">
      <h1 className="visually-hidden">Chord Builder</h1>
      <section className="chord-toolbar">
        <div className="song-context"><strong>{draft.title || 'Untitled song'}</strong>{scaleEntry ? <span>SCALE <b>{scaleEntry.scale} {scaleEntry.type}</b></span> : draft.defaultKey ? <span>KEY <b>{draft.defaultKey}</b></span> : null}{draft.bpm && <span>TEMPO <b>{draft.bpm} BPM</b></span>}{draft.timeSignature && <span>METER <b>{draft.timeSignature}</b></span>}</div>
        <div className="mode-pill">{activeChord ? <>Click a word or chord box to attach <b>{activeChord}</b></> : 'Pick a chord below, then click a word or chord box to attach it.'}</div>
        <div className="chord-controls">
          <label className="scale-select-label">
            SCALE
            <select value={selectedScale} onChange={(event) => {
              setSelectedScale(event.target.value);
              setActiveChord('');
            }}>
              <option value="">Select a scale</option>
              {scales.map((entry) => (
                <option key={scaleOptionValue(entry)} value={scaleOptionValue(entry)}>
                  {entry.scale} {entry.type}
                </option>
              ))}
            </select>
          </label>
          <div className="palette-label">CHORDS:</div>
          {palette.map((chord, index) => <button className={activeChord === chord ? 'chord-pill selected' : 'chord-pill'} key={`${chord}-${index}`} onClick={() => setActiveChord(chord)} type="button">{chord}</button>)}
          <form onSubmit={addChord}><input aria-label="Custom chord" onChange={(event) => setCustomChord(event.target.value)} placeholder="Extra chord" value={customChord} /><button type="submit">+ Add</button></form>
          <select defaultValue="" onChange={(event) => event.target.value && setCustomChord(event.target.value)}><option value="" disabled>+ Insert Section Tag</option><option>{'{Intro}'}</option><option>{'{Verse}'}</option><option>{'{Chorus}'}</option><option>{'{Bridge}'}</option></select>
        </div>
      </section>

      <div className="chord-split">
        <section className="chord-panel lyric-canvas">
          <div className="chord-panel-heading">
            <h2>✎ &nbsp; Interactive Lyric Canvas</h2>
            <div className="chord-canvas-actions">
              <button
                className="add-chord-box"
                draggable="true"
                onClick={addChordBoxLine}
                onDragEnd={() => {
                  setDraggingChordBox(false);
                  setActiveDropTarget(null);
                }}
                onDragStart={(event) => {
                  event.dataTransfer.setData('text/plain', 'setlist-chord-box');
                  event.dataTransfer.effectAllowed = 'copy';
                  setDraggingChordBox(true);
                }}
                title="Click to add at the end of the selected lyric line, or drag to choose a position"
                type="button"
              >
                Add Chord Box
              </button>
              <button className="clear-chords" onClick={() => {
                setAttached({});
                setEditorLines((current) => current.map((line) => (
                  line.type === 'chords'
                    ? { ...line, chords: line.chords.map(() => '') }
                    : line.type === 'lyrics'
                      ? { ...line, chordBoxes: (line.chordBoxes || []).map((box) => ({ ...box, chords: box.chords.map(() => '') })) }
                      : line
                )));
              }} type="button">Clear All Chords</button>
            </div>
          </div>
          <div
            className={`token-canvas ${draggingChordBox ? 'token-canvas--dragging' : ''}`}
            onDragOver={handleChordBoxDragOver}
            onDrop={handleChordBoxDrop}
          >
              {lines.length === 0 && <p className="helper-text">Add lyrics or drag a chord box here.</p>}
              {lines.map((line, lineIndex) => {
                if (line.type === 'section') return <div className="token-section" data-editor-line={lineIndex} key={lineIndex}>{line.section}</div>;
                if (line.type === 'blank') return <div aria-hidden="true" className="token-line token-line--blank" data-editor-line={lineIndex} key={lineIndex} />;
                if (line.type === 'chords') return (
                  <div className="chord-box-line" data-editor-line={lineIndex} key={lineIndex}>
                    <div className="chord-boxes">
                      {line.chords.map((chord, boxIndex) => (
                        <span className="inline-chord-box" key={boxIndex}>
                          <button
                            aria-label={`Chord box ${boxIndex + 1}${chord ? `: ${chord}` : ''}`}
                            className={chord ? 'chord-only-box chord-only-box--filled' : 'chord-only-box'}
                            onClick={() => updateLegacyChordBox(lineIndex, boxIndex)}
                            title={activeChord ? `Add ${activeChord}` : 'Select a chord first'}
                            type="button"
                          >
                            {chord || 'Chord'}
                          </button>
                          <button aria-label={`Remove chord box ${boxIndex + 1}`} className="chord-box-remove" onClick={() => removeLegacyChordBox(lineIndex, boxIndex)} type="button">×</button>
                        </span>
                      ))}
                    </div>
                  </div>
                );
                const inlineItems = [];
                for (let wordIndex = 0; wordIndex <= line.words.length; wordIndex += 1) {
                  if (activeDropTarget?.lineIndex === lineIndex && activeDropTarget.wordIndex === wordIndex) {
                    inlineItems.push(<span aria-hidden="true" className="inline-chord-drop-indicator" key={`drop-${wordIndex}`} />);
                  }
                  (line.chordBoxes || []).forEach((box, boxIndex) => {
                    if (box.position !== wordIndex) return;
                    inlineItems.push(
                      <span className="inline-chord-box" key={`box-${boxIndex}`}>
                        <button
                          aria-label={`Inline chord box ${boxIndex + 1}${box.chords[0] ? `: ${box.chords[0]}` : ''}`}
                          className={box.chords[0] ? 'chord-only-box chord-only-box--filled' : 'chord-only-box'}
                          onClick={() => updateChordBox(lineIndex, boxIndex)}
                          title={activeChord ? `Add ${activeChord}` : 'Select a chord first'}
                          type="button"
                        >
                          {box.chords[0] || 'Chord'}
                        </button>
                        <button aria-label="Remove inline chord box" className="chord-box-remove" onClick={() => removeInlineChordBox(lineIndex, boxIndex)} type="button">×</button>
                      </span>
                    );
                  });
                  if (wordIndex < line.words.length) {
                    const word = line.words[wordIndex];
                    const tokenId = `${lineIndex}:${wordIndex}`;
                    inlineItems.push(
                      <button
                        className={`word-token ${attached[tokenId] ? 'has-chord' : ''}`}
                        data-editor-word-index={wordIndex}
                        key={tokenId}
                        onClick={() => {
                          setActiveLineIndex(lineIndex);
                          if (activeChord) setAttached((current) => {
                            const next = { ...current };
                            if (next[tokenId] === activeChord) delete next[tokenId];
                            else next[tokenId] = activeChord;
                            return next;
                          });
                        }}
                        type="button"
                      >
                        <span className="attached-chord">{attached[tokenId] || ''}</span><span>{word}</span>
                      </button>
                    );
                  }
                }
                return (
                  <div className="token-line" data-editor-line={lineIndex} data-editor-type="lyrics" key={lineIndex}>
                    {inlineItems}
                  </div>
                );
              })}
          </div>
        </section>
      </div>
      <footer className="chord-actions"><div><span>Transpose: <button onClick={() => transposeEditor(-1)} type="button">-1</button><b>{offset > 0 ? '+' : ''}{offset}{(scaleEntry?.scale || draft.defaultKey) ? ` (${scaleEntry?.scale || draft.defaultKey})` : ''}</b><button onClick={() => transposeEditor(1)} type="button">+1</button></span></div><div><span aria-live="polite" className="save-state">{isDirty ? 'Unsaved changes' : 'All changes saved'}</span><button className={saved ? 'saved' : ''} disabled={saving} onClick={saveSong} type="button">{saving ? 'Saving…' : saved ? '✓ Saved' : 'Save Song'}</button></div></footer>
    </div>
    )
  );
}
