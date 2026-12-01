// Transpose in Stage View belongs to one gig: each song of a setlist keeps
// its own key change, and nothing changes the song in the library or in
// other setlists.

const MAX_TRANSPOSE = 12;

/** Keeps a transpose within one octave either way. */
export function clampTranspose(value) {
  return Math.max(-MAX_TRANSPOSE, Math.min(MAX_TRANSPOSE, Math.trunc(value) || 0));
}

/**
 * The key change for one song of the gig; 0 means the written key.
 * @param {Record<string, number> | undefined} transposes song id to semitones
 * @param {string} songId
 * @returns {number}
 */
export function songTransposeOf(transposes, songId) {
  return clampTranspose(transposes?.[songId] ?? 0);
}

/**
 * Returns a new map with one song's key change set. A song moved back to its
 * written key is dropped so the saved map stays small.
 * @param {Record<string, number> | undefined} transposes
 * @param {string} songId
 * @param {number} semitones
 * @returns {Record<string, number>}
 */
export function withSongTranspose(transposes, songId, semitones) {
  const { [songId]: _previous, ...others } = transposes || {};
  const value = clampTranspose(semitones);
  return value === 0 ? others : { ...others, [songId]: value };
}

/**
 * Decides what a follower stores for the leader's current song when a relay
 * update arrives.
 *
 * - First time the band reaches a song: adopt the leader's key, unless the
 *   singer already set their own key for it.
 * - The leader changes the key of the song they are on: apply it, replacing
 *   the singer's own choice.
 * - Anything else (scroll updates, repeats): keep what the follower has.
 * @param {{ songId?: string, transpose?: number } | null} previous last leader state seen
 * @param {{ songId?: string, transpose?: number }} remote the new leader state
 * @param {number | undefined} own the follower's stored key change for remote.songId
 * @returns {number | undefined} the value to store, or undefined to keep the current one
 */
export function followerTransposeUpdate(previous, remote, own) {
  if (!remote?.songId || !Number.isFinite(remote.transpose)) return undefined;
  const sameSong = previous?.songId === remote.songId;
  if (sameSong && previous.transpose !== remote.transpose) return clampTranspose(remote.transpose);
  if (!sameSong && own === undefined) return clampTranspose(remote.transpose);
  return undefined;
}
