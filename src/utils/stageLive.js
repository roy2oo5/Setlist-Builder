// Live sync rules shared by the members' Stage View and the Admin's stage
// player. The same paths work on the hosted API and on the hotspot relay.

const LIVE_PATH = '/api/stage/live';
const GIG_PACK_PATH = '/api/stage/gig-pack';

// The server closes with these when trying again cannot help: the sign-in
// expired (4401), the account has no band (4403), or the same account
// opened Stage View on a newer screen (4409). Coming back to the page still
// tries once more.
const FINAL_CLOSE_CODES = new Set([4401, 4403, 4409]);

/**
 * Stored as the seen content version after a failed download, so the next
 * live update tries again (real versions are never negative).
 */
export const RETRY_CONTENT_REFRESH = -1;

/**
 * @param {string} base an origin such as https://bandbook.co
 * @returns {string} the live sync WebSocket address
 */
export function liveSyncURL(base) {
  const url = new URL(`${base}${LIVE_PATH}`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

/**
 * @param {string} base an origin
 * @param {string} [setlistId] the gig to download; empty for the newest
 * @returns {string}
 */
export function gigPackURL(base, setlistId) {
  const url = `${base}${GIG_PACK_PATH}`;
  return setlistId ? `${url}?setlistId=${encodeURIComponent(setlistId)}` : url;
}

/**
 * @param {number} closeCode the WebSocket close code
 * @returns {boolean} false when the server refused for good
 */
export function shouldReconnect(closeCode) {
  return !FINAL_CLOSE_CODES.has(closeCode);
}

/**
 * Whether a device must download the gig again after a live update.
 * @param {{ packSetlistId: string, seenContentVersion: number | undefined }} device
 *   the gig it has and the content version it last saw (undefined before
 *   the first update since the page opened, RETRY_CONTENT_REFRESH after a
 *   failed download)
 * @param {{ setlistId?: string, contentVersion?: number }} remote the live state
 * @returns {{ setlistId: string, switchSetlist: boolean } | null}
 */
export function packRefreshFor(device, remote) {
  if (remote.setlistId && remote.setlistId !== device.packSetlistId) {
    return { setlistId: remote.setlistId, switchSetlist: true };
  }
  const version = remote.contentVersion || 0;
  // First update since the page opened: its own download may have raced a
  // save, so check once if anything was saved since the server started.
  // After that any difference, even a lower version after a restart, means
  // songs or setlists may have changed.
  const changed = device.seenContentVersion === undefined ? version !== 0 : version !== device.seenContentVersion;
  if (!changed) return null;
  return { setlistId: device.packSetlistId || remote.setlistId || '', switchSetlist: false };
}

/**
 * How long a message may wait for the connection. Older ones are dropped: a
 * phone waking from its lock must not replay what its leader did minutes ago.
 */
export const PENDING_MAX_AGE_MS = 10000;

/**
 * @typedef {Record<string, { message: { type: string }, queuedAt: number }>} PendingMessages
 * one message per type, in the order they last happened
 */

/**
 * Adds a message to send once connected, replacing an older one of its kind.
 * @param {PendingMessages} pending
 * @param {{ type: string }} message
 * @param {number} now
 * @returns {PendingMessages} a new queue
 */
export function queueLiveMessage(pending, message, now) {
  const kept = Object.fromEntries(Object.entries(pending).filter(([type]) => (
    type !== message.type &&
    // A new song starts at its top: a waiting scroll was for the old song.
    !(message.type === 'CHANGE_SONG' && type === 'SCROLL_POSITION')
  )));
  return { ...kept, [message.type]: { message, queuedAt: now } };
}

/**
 * @param {PendingMessages} pending
 * @param {number} now
 * @returns {{ type: string }[]} the messages still worth sending, oldest first
 */
export function messagesToSend(pending, now) {
  return Object.values(pending)
    .filter((entry) => now - entry.queuedAt <= PENDING_MAX_AGE_MS)
    .map((entry) => entry.message);
}

/**
 * Whether the stage player should repeat its last song and scroll position
 * when its connection opens again. Only when nobody has moved the band since
 * (an old tab or a phone waking from its lock must not pull the band back):
 * the server lost its state (restart), or still has this player's song.
 * @param {{ setlistId?: string, songId?: string }} serverState the first state after connecting
 * @param {{ setlistId: string, songId: string } | null} lastAnnounced what this player last sent
 * @returns {boolean}
 */
export function shouldReannounce(serverState, lastAnnounced) {
  if (!lastAnnounced) return false;
  if (!serverState.setlistId) return true;
  return serverState.setlistId === lastAnnounced.setlistId && serverState.songId === lastAnnounced.songId;
}
