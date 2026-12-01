// Setlist Builder: create or edit a setlist and its categories.
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { undoableActions } from '../utils/undoableActions';
import { useLocation } from 'react-router-dom';
import { adminRequest } from '../api/adminClient';
import { showNotice } from '../utils/noticeStore';
import useAppNavigate from '../hooks/useAppNavigate';

export function SetlistBuilderPage() {
  const hiddenIds = useSyncExternalStore(undoableActions.subscribe, undoableActions.getSnapshot);
  const appNavigate = useAppNavigate();
  const location = useLocation();
  const editSetlistID = new URLSearchParams(location.search).get('edit') || '';
  const [title, setTitle] = useState('');
  const [search, setSearch] = useState('');
  const [pushed, setPushed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [librarySongs, setLibrarySongs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [activeCategoryID, setActiveCategoryID] = useState('');

  useEffect(() => {
    const setlistsRequest = editSetlistID ? adminRequest('/api/admin/setlists') : Promise.resolve([]);
    Promise.all([adminRequest('/api/admin/songs?view=summary'), setlistsRequest])
      .then(([items, setlists]) => {
        const mapped = (items || []).map((song) => ({
          id: song.id,
          title: song.title,
          artist: song.artist,
          key: song.defaultKey,
          bpm: song.bpm,
        }));
        setLibrarySongs(mapped);
        if (editSetlistID) {
          const setlistToEdit = setlists.find((setlist) => setlist.id === editSetlistID);
          if (!setlistToEdit) throw new Error('The selected setlist could not be found.');
          setTitle(setlistToEdit.gigName || '');
          const loadedCategories = (setlistToEdit.categories || []).map((category) => ({
            id: category.id,
            name: category.name,
            songIds: [...(category.songIds || [])],
          }));
          setCategories(loadedCategories);
          setActiveCategoryID(loadedCategories[0]?.id || '');
        }
      })
      .catch((error) => showNotice(`Could not load your songs and setlists. ${error.message}`));
  }, [editSetlistID]);

  // Songs being deleted (still undoable) are not offered.
  const available = librarySongs.filter((song) => !hiddenIds.includes(song.id) &&
    `${song.title || ''} ${song.artist || ''}`.toLowerCase().includes(search.toLowerCase())
  );
  const activeCategory = categories.find((category) => category.id === activeCategoryID);
  const totalSongs = categories.reduce((total, category) => total + category.songIds.length, 0);
  const songById = new Map(librarySongs.map((song) => [song.id, song]));

  function addCategory() {
    const name = window.prompt('Category name');
    if (!name?.trim()) return;
    const category = {
      id: `${Date.now()}`,
      name: name.trim(),
      songIds: [],
    };
    setCategories((current) => [...current, category]);
    setActiveCategoryID(category.id);
  }

  function removeCategory(categoryID) {
    setCategories((current) => current.filter((category) => category.id !== categoryID));
    if (activeCategoryID === categoryID) setActiveCategoryID('');
  }

  function addSongToCategory(song) {
    if (!activeCategoryID) {
      showNotice('Create or select a category first, then add songs to it.');
      return;
    }
    setCategories((current) => current.map((category) => {
      if (category.id !== activeCategoryID) return category;
      if (category.songIds.includes(song.id)) return category;
      return { ...category, songIds: [...category.songIds, song.id] };
    }));
  }

  function removeSong(categoryID, songID) {
    setCategories((current) => current.map((category) =>
      category.id === categoryID
        ? { ...category, songIds: category.songIds.filter((id) => id !== songID) }
        : category
    ));
  }

  function moveCategory(categoryID, direction) {
    setCategories((current) => {
      const index = current.findIndex((category) => category.id === categoryID);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function moveSong(categoryID, songIndex, direction) {
    setCategories((current) => current.map((category) => {
      if (category.id !== categoryID) return category;
      const target = songIndex + direction;
      if (target < 0 || target >= category.songIds.length) return category;
      const songIds = [...category.songIds];
      [songIds[songIndex], songIds[target]] = [songIds[target], songIds[songIndex]];
      return { ...category, songIds };
    }));
  }

  async function pushStage() {
    if (!title.trim()) {
      showNotice('Name the setlist before saving.');
      return;
    }
    setSaving(true);
    try {
      const allSongIDs = categories.flatMap((category) => category.songIds);
      const saved = await adminRequest('/api/admin/setlists', {
        method: 'POST',
        body: JSON.stringify({
          id: editSetlistID || undefined,
          gigName: title.trim(),
          songIds: allSongIDs,
          categories,
          isActive: true,
        }),
      });
      if (editSetlistID) {
        appNavigate(`/admin/setlists/view?selected=${encodeURIComponent(saved.id || editSetlistID)}`);
        return;
      }
      setPushed(true);
      setTitle('');
      setSearch('');
      setCategories([]);
      setActiveCategoryID('');
      window.setTimeout(() => setPushed(false), 2800);
    } catch (error) {
      showNotice(`Could not save the setlist. ${error.message}`);
    } finally {
      setSaving(false);
    }
  }

  const saveLabel = saving ? 'Saving...' : pushed ? 'Saved' : editSetlistID ? 'Save Changes' : 'Save Setlist';

  return (
    <div className="setlist-page">
      <h1 className="visually-hidden">{editSetlistID ? 'Edit setlist' : 'Setlist Builder'}</h1>
      <header className="setlist-header">
        <div className="setlist-title-block">
          <label>{editSetlistID ? 'Edit setlist name' : 'Setlist name'}</label>
          <input onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Friday Gig" value={title} />
        </div>
        <div className="setlist-header-actions">
          {editSetlistID && <button onClick={() => appNavigate(`/admin/setlists/view?selected=${encodeURIComponent(editSetlistID)}`)} type="button">Cancel Edit</button>}
          <button className="amber-button" disabled={saving} onClick={pushStage} type="button">{saveLabel}</button>
        </div>
        <div className="setlist-metrics">
          <div><small>Categories</small><strong>{categories.length}</strong></div>
          <div><small>Total songs</small><strong>{totalSongs}</strong></div>
          <div><small>Library songs</small><strong>{librarySongs.length}</strong></div>
        </div>
      </header>

      <div className="setlist-columns">
        <section className="setlist-library">
          <div className="setlist-card-heading">
            <h2>Song Library</h2>
            <span>{librarySongs.length} songs</span>
          </div>
          <input className="library-search" onChange={(event) => setSearch(event.target.value)} placeholder="Search songs" value={search} />
          <div className="setlist-category-select">
            <label>Add selected song to</label>
            <select value={activeCategoryID} onChange={(event) => setActiveCategoryID(event.target.value)}>
              <option value="">Select category</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </div>
          <div className="library-list">
            {available.length === 0 ? <p className="library-empty">No songs available.</p> : available.map((song) => (
              <div className="library-song" key={song.id}>
                <div><strong>{song.title}</strong><small>{song.artist || 'Unknown artist'}{song.key ? ` • ${song.key}` : ''}{song.bpm ? ` • ${song.bpm} BPM` : ''}</small></div>
                <button onClick={() => addSongToCategory(song)} type="button">+ Add</button>
              </div>
            ))}
          </div>
        </section>

        <section className="setlist-categories">
          <div className="category-toolbar">
            <div><h2>Setlist Categories</h2><p>Organize the gig playlist into sections.</p></div>
            <button className="amber-button" onClick={addCategory} type="button">+ Add Category</button>
          </div>
          {categories.length === 0 ? (
            <div className="category-empty">Create a category, then add songs from the library.</div>
          ) : categories.map((category, categoryIndex) => (
            <article className={`setlist-category ${activeCategoryID === category.id ? 'setlist-category--active' : ''}`} key={category.id}>
              <header onClick={() => setActiveCategoryID(category.id)}>
                <div><strong>{category.name}</strong><span>{category.songIds.length} songs</span></div>
                <div className="category-actions">
                  <button title="Move category up" onClick={(event) => { event.stopPropagation(); moveCategory(category.id, -1); }} disabled={categoryIndex === 0} type="button">↑</button>
                  <button title="Move category down" onClick={(event) => { event.stopPropagation(); moveCategory(category.id, 1); }} disabled={categoryIndex === categories.length - 1} type="button">↓</button>
                  <button title="Delete category" onClick={(event) => { event.stopPropagation(); removeCategory(category.id); }} type="button">×</button>
                </div>
              </header>
              <div className="category-songs">
                {category.songIds.length === 0 ? (
                  <p>Select this category, then add songs from the library.</p>
                ) : category.songIds.map((songID, songIndex) => {
                  const song = songById.get(songID);
                  if (!song) return null;
                  return (
                    <div className="set-song" key={songID}>
                      <b className="song-index">{String(songIndex + 1).padStart(2, '0')}</b>
                      <div className="set-song-info"><strong>{song.title}</strong><span>{song.artist || 'Unknown artist'}{song.key ? ` • ${song.key}` : ''}{song.bpm ? ` • ${song.bpm} BPM` : ''}</span></div>
                      <div className="set-song-actions">
                        <button onClick={() => moveSong(category.id, songIndex, -1)} disabled={songIndex === 0} type="button">↑</button>
                        <button onClick={() => moveSong(category.id, songIndex, 1)} disabled={songIndex === category.songIds.length - 1} type="button">↓</button>
                        <button onClick={() => removeSong(category.id, songID)} type="button">Remove</button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
        </section>
      </div>
      <footer className="setlist-footer"><strong>{totalSongs} songs in setlist</strong><button className="amber-button" disabled={saving} onClick={pushStage} type="button">{saveLabel}</button></footer>
    </div>
  );
}
