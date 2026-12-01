// Setlist Builder: create or edit a setlist and its categories.
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Trash2, X } from 'lucide-react';
import { undoableActions } from '../utils/undoableActions';
import { useLocation } from 'react-router-dom';
import { adminRequest } from '../api/adminClient';
import { countLabel } from '../utils/messages';
import { showNotice } from '../utils/noticeStore';
import useAppNavigate from '../hooks/useAppNavigate';

// Row-sized icons for the library and category controls.
const ROW_ICON = { 'aria-hidden': true, size: 16, strokeWidth: 2 };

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
  // Stacked layouts (1100px and below) show one view at a time instead of
  // scrolling areas inside the page: the library to pick from, or the setlist.
  const [pane, setPane] = useState(editSetlistID ? 'setlist' : 'library');
  const switchRef = useRef(null);
  const columnsRef = useRef(null);

  useEffect(() => {
    // The switch stays pinned; if the page is scrolled past the top of the
    // views, bring the newly chosen view's top up under the switch.
    const bar = switchRef.current;
    const columns = columnsRef.current;
    if (!bar || !columns || getComputedStyle(bar).display === 'none') return;
    const overlap = columns.getBoundingClientRect().top - bar.getBoundingClientRect().bottom;
    if (overlap < 0) columns.closest('.main-content')?.scrollBy({ top: overlap });
  }, [pane]);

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
    <div className="page setlist-page">
      <h1 className="visually-hidden">{editSetlistID ? 'Edit setlist' : 'Setlist Builder'}</h1>
      <header className="setlist-header">
        <label className="setlist-name-label" htmlFor="setlist-name">{editSetlistID ? 'Edit setlist name' : 'Setlist name'}</label>
        <input className="setlist-name-input" id="setlist-name" onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Friday Gig" value={title} />
        <p className="setlist-summary">
          {countLabel(categories.length, 'category', 'categories')} · {countLabel(totalSongs, 'song', 'songs')} · {countLabel(librarySongs.length, 'song', 'songs')} in the library
        </p>
      </header>

      <div className="setlist-switch" ref={switchRef}>
        <div aria-label="Show" className="setlist-switch__track" role="group">
          <button aria-pressed={pane === 'library'} onClick={() => setPane('library')} type="button">Song Library</button>
          <button aria-pressed={pane === 'setlist'} onClick={() => setPane('setlist')} type="button">Setlist <span>{totalSongs}</span></button>
        </div>
      </div>

      <div className={`setlist-columns setlist-columns--${pane}`} ref={columnsRef}>
        <section className="setlist-library">
          <div className="setlist-card-heading">
            <h2>Song Library</h2>
            <span>{librarySongs.length} songs</span>
          </div>
          <input aria-label="Search songs" className="library-search" onChange={(event) => setSearch(event.target.value)} placeholder="Search songs" value={search} />
          <div className="setlist-category-select">
            {categories.length === 0 ? (
              <>
                <span className="setlist-category-select__label">Add songs to</span>
                <button className="setlist-first-category" onClick={addCategory} type="button"><Plus {...ROW_ICON} />Create a category first</button>
              </>
            ) : (
              <>
                <label htmlFor="add-to-category">Add songs to</label>
                <select id="add-to-category" value={activeCategoryID} onChange={(event) => setActiveCategoryID(event.target.value)}>
                  <option value="">Select category</option>
                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </>
            )}
          </div>
          <div className="library-list">
            {available.length === 0 ? <p className="library-empty">No songs available.</p> : available.map((song) => {
              const added = Boolean(activeCategory?.songIds.includes(song.id));
              return (
                <div className={`library-song ${added ? 'library-song--added' : ''}`} key={song.id}>
                  <div>
                    <strong>{song.title}</strong>
                    <small>{song.artist || 'Unknown artist'}{song.key ? ` • ${song.key}` : ''}{song.bpm ? ` • ${song.bpm} BPM` : ''}</small>
                  </div>
                  <button
                    aria-label={added ? `${song.title} is in ${activeCategory.name}` : `Add ${song.title}${activeCategory ? ` to ${activeCategory.name}` : ''}`}
                    className="add-song-button"
                    disabled={added}
                    onClick={() => addSongToCategory(song)}
                    title={added ? `In ${activeCategory.name}` : activeCategory ? `Add to ${activeCategory.name}` : 'Add to a category'}
                    type="button"
                  >
                    {added ? <Check {...ROW_ICON} strokeWidth={2.25} /> : <Plus {...ROW_ICON} strokeWidth={2.25} />}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="setlist-categories">
          <div className="category-toolbar">
            <div><h2>Setlist Categories</h2><p>Organize the gig playlist into sections.</p></div>
            <button className="amber-button" onClick={addCategory} type="button"><Plus {...ROW_ICON} strokeWidth={2} />Add Category</button>
          </div>
          <div className="category-list">
          {categories.length === 0 ? (
            <div className="category-empty">Create a category, then add songs from the library.</div>
          ) : categories.map((category, categoryIndex) => (
            <article className={`setlist-category ${activeCategoryID === category.id ? 'setlist-category--active' : ''}`} key={category.id}>
              <header onClick={() => setActiveCategoryID(category.id)}>
                <div><strong>{category.name}</strong><span>{countLabel(category.songIds.length, 'song', 'songs')}</span></div>
                <div className="category-actions">
                  <button aria-label={`Move ${category.name} up`} className="icon-button" disabled={categoryIndex === 0} onClick={(event) => { event.stopPropagation(); moveCategory(category.id, -1); }} title="Move up" type="button"><ArrowUp {...ROW_ICON} /></button>
                  <button aria-label={`Move ${category.name} down`} className="icon-button" disabled={categoryIndex === categories.length - 1} onClick={(event) => { event.stopPropagation(); moveCategory(category.id, 1); }} title="Move down" type="button"><ArrowDown {...ROW_ICON} /></button>
                  <button aria-label={`Delete category ${category.name}`} className="icon-button icon-button--danger" onClick={(event) => { event.stopPropagation(); removeCategory(category.id); }} title="Delete category" type="button"><Trash2 {...ROW_ICON} /></button>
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
                        <button aria-label={`Move ${song.title} up`} className="icon-button" disabled={songIndex === 0} onClick={() => moveSong(category.id, songIndex, -1)} title="Move up" type="button"><ArrowUp {...ROW_ICON} /></button>
                        <button aria-label={`Move ${song.title} down`} className="icon-button" disabled={songIndex === category.songIds.length - 1} onClick={() => moveSong(category.id, songIndex, 1)} title="Move down" type="button"><ArrowDown {...ROW_ICON} /></button>
                        <button aria-label={`Remove ${song.title} from ${category.name}`} className="icon-button" onClick={() => removeSong(category.id, songID)} title="Remove from setlist" type="button"><X {...ROW_ICON} /></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          ))}
          </div>
        </section>
      </div>

      {/* Checkout-style save bar: floats over the page while you scroll, with
          the running totals on the left and the one Save action on the right. */}
      <footer aria-label="Save setlist" className="setlist-dock" role="region">
        <div className="setlist-dock__summary">
          <strong>{countLabel(totalSongs, 'song', 'songs')}</strong>
          <span>{countLabel(categories.length, 'category', 'categories')}{title.trim() ? ` · ${title.trim()}` : ''}</span>
        </div>
        <div className="setlist-dock__actions">
          {editSetlistID && <button className="setlist-dock__cancel" onClick={() => appNavigate(`/admin/setlists/view?selected=${encodeURIComponent(editSetlistID)}`)} type="button">Cancel Edit</button>}
          <button className="amber-button setlist-dock__save" disabled={saving} onClick={pushStage} type="button">{saveLabel}</button>
        </div>
      </footer>
    </div>
  );
}
