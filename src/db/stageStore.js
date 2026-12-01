import { getAdminUser } from '../api/adminClient';

const DATABASE_NAME = 'setlist-builder-stage';
const DATABASE_VERSION = 1;
const STORE_NAME = 'gig-packs';
const ACTIVE_PACK_KEY = 'active';
const PACK_FALLBACK_KEY = 'stage_gig_pack';
const SETTINGS_KEY = 'stage_device_settings';
const POSITION_KEY_PREFIX = 'stage_last_position';
const TRANSPOSE_KEY_PREFIX = 'stage_gig_transposes';

function activePackKey() {
  const bandID = getAdminUser()?.band?.id;
  return bandID ? `band:${bandID}` : ACTIVE_PACK_KEY;
}

function fallbackPackKey() {
  const bandID = getAdminUser()?.band?.id;
  return bandID ? `${PACK_FALLBACK_KEY}:${bandID}` : PACK_FALLBACK_KEY;
}

function openStageDatabase() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable.'));
      return;
    }
    const request = window.indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Unable to open the offline gig store.'));
    request.onblocked = () => reject(new Error('The offline gig store is blocked by another tab.'));
  });
}

function readLocalPack() {
  try {
    const stored = window.localStorage.getItem(fallbackPackKey());
    return stored ? JSON.parse(stored) : null;
  } catch (error) {
    console.warn('Could not read the local gig-pack fallback:', error);
    return null;
  }
}

export async function loadGigPack() {
  try {
    const database = await openStageDatabase();
    try {
      const pack = await new Promise((resolve, reject) => {
        const request = database.transaction(STORE_NAME, 'readonly')
          .objectStore(STORE_NAME)
          .get(activePackKey());
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error || new Error('Unable to read the offline gig pack.'));
      });
      return pack || readLocalPack();
    } finally {
      database.close();
    }
  } catch (error) {
    console.warn('Could not read the IndexedDB gig pack; trying local storage:', error);
    return readLocalPack();
  }
}

export async function saveGigPack(pack) {
  let indexedDBError;
  try {
    const database = await openStageDatabase();
    try {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).put(pack, activePackKey());
        transaction.oncomplete = resolve;
        transaction.onerror = () => reject(transaction.error || new Error('Unable to cache the gig pack.'));
        transaction.onabort = () => reject(transaction.error || new Error('The gig-pack cache transaction was aborted.'));
      });
    } finally {
      database.close();
    }
    return 'indexedDB';
  } catch (error) {
    indexedDBError = error;
  }

  try {
    window.localStorage.setItem(fallbackPackKey(), JSON.stringify(pack));
    return 'localStorage';
  } catch (fallbackError) {
    throw new Error(`Could not save this gig pack offline. IndexedDB: ${indexedDBError.message} Local storage: ${fallbackError.message}`);
  }
}

function positionKey(setlistID) {
  const bandID = getAdminUser()?.band?.id || 'local';
  return `${POSITION_KEY_PREFIX}:${bandID}:${setlistID}`;
}

/**
 * The song this device was showing for a setlist, so a reload or a locked
 * phone resumes mid-gig instead of jumping back to the first song.
 * @param {string} setlistID
 * @returns {{ songId: string, categoryId: string } | null}
 */
export function loadLastPosition(setlistID) {
  if (!setlistID) return null;
  try {
    return JSON.parse(window.localStorage.getItem(positionKey(setlistID)) || 'null');
  } catch {
    return null;
  }
}

export function saveLastPosition(setlistID, position) {
  if (!setlistID || !position?.songId) return;
  try {
    window.localStorage.setItem(positionKey(setlistID), JSON.stringify(position));
  } catch (error) {
    console.warn('Could not remember the Stage View position:', error);
  }
}

function transposeKeyFor(setlistID) {
  const bandID = getAdminUser()?.band?.id || 'local';
  return `${TRANSPOSE_KEY_PREFIX}:${bandID}:${setlistID}`;
}

/**
 * Per-song key changes made in Stage View for one gig (setlist). They never
 * apply to other setlists or change the song in the library.
 * @param {string} setlistID
 * @returns {Record<string, number>} song id to semitones
 */
export function loadGigTransposes(setlistID) {
  if (!setlistID) return {};
  try {
    const stored = JSON.parse(window.localStorage.getItem(transposeKeyFor(setlistID)) || '{}');
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  } catch {
    return {};
  }
}

export function saveGigTransposes(setlistID, transposes) {
  if (!setlistID) return;
  try {
    if (Object.keys(transposes || {}).length === 0) {
      window.localStorage.removeItem(transposeKeyFor(setlistID));
    } else {
      window.localStorage.setItem(transposeKeyFor(setlistID), JSON.stringify(transposes));
    }
  } catch (error) {
    console.warn('Could not save the gig key changes:', error);
  }
}

export function loadDeviceSettings() {
  try {
    return JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || '{}');
  } catch (error) {
    console.warn('Could not load Stage View settings:', error);
    return {};
  }
}

export function saveDeviceSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn('Could not persist Stage View settings:', error);
  }
}
