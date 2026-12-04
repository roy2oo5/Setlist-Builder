import { useCallback, useEffect, useMemo, useRef } from 'react';
import useStageSync from './useStageSync';
import { getReaderScrollAnchor, sameScrollAnchor } from '../utils/scrollAnchor';
import { shouldReannounce } from '../utils/stageLive';

// At most ten scroll updates a second: enough for followers to keep up with
// auto-scroll, light for the band's phones and the server.
const SCROLL_SEND_INTERVAL_MS = 100;
// A tap on Next or a category smooth-scrolls past the songs in between;
// those must not be announced as song changes. The hold ends when the
// scroll does (scrollend), or after this long where browsers lack scrollend.
const JUMP_SCROLL_HOLD_MS = 1500;

/**
 * @typedef {{ key: string, song: { id: string }, category: { id: string } }} StageEntry
 */

/**
 * The Admin's stage player leads the band: members' Stage View follows its
 * song, the song's key and the scroll position. The player never follows
 * anyone; it only reads the server's state to decide, after reconnecting,
 * whether to restore its position or leave the band where someone else put it.
 * @param {string} setlistId the setlist open in the player
 */
export default function useStageLeader(setlistId) {
  const lastSongRef = useRef(null);
  const lastScrollRef = useRef(null);
  const holdUntilRef = useRef(0);
  const scrollTimerRef = useRef(0);
  const queuedScrollRef = useRef(null);
  const awaitingServerStateRef = useRef(false);
  const syncRef = useRef(null);

  const sync = useStageSync((serverState) => {
    if (!awaitingServerStateRef.current) return;
    awaitingServerStateRef.current = false;
    const song = lastSongRef.current;
    if (!shouldReannounce(serverState, song)) return;
    syncRef.current.sendChangeSong(song.setlistId, song.songId, song.categoryId, song.transpose);
    const scroll = lastScrollRef.current;
    if (scroll) syncRef.current.sendScrollPosition(scroll.line, scroll.offset);
  }, () => {
    // The server answers with its current state; restore or yield then.
    awaitingServerStateRef.current = true;
  });
  syncRef.current = sync;

  useEffect(() => () => window.clearTimeout(scrollTimerRef.current), []);

  /** Moves the band to an entry, in the given key. Repeats are skipped. */
  const announceSong = useCallback((entry, transpose) => {
    if (!entry || !setlistId) return;
    const last = lastSongRef.current;
    if (last?.setlistId === setlistId && last.key === entry.key && last.transpose === transpose) return;
    lastSongRef.current = {
      setlistId,
      key: entry.key,
      songId: entry.song.id,
      categoryId: entry.category.id,
      transpose,
    };
    // The server starts a new song at its top.
    lastScrollRef.current = null;
    queuedScrollRef.current = null;
    syncRef.current.sendChangeSong(setlistId, entry.song.id, entry.category.id, transpose);
  }, [setlistId]);

  /** A tap moved to an entry: announce it and ignore the smooth scroll there. */
  const announceJump = useCallback((entry, transpose) => {
    holdUntilRef.current = performance.now() + JUMP_SCROLL_HOLD_MS;
    announceSong(entry, transpose);
  }, [announceSong]);

  /** Changes the key of the band's current song, if it is this entry. */
  const announceTranspose = useCallback((entry, transpose) => {
    const last = lastSongRef.current;
    if (!entry || last?.key !== entry.key || last.transpose === transpose) return;
    lastSongRef.current = { ...last, transpose };
    syncRef.current.sendTranspose(transpose);
  }, []);

  const sendQueuedScroll = useCallback(() => {
    scrollTimerRef.current = 0;
    const scroll = queuedScrollRef.current;
    if (!scroll) return;
    queuedScrollRef.current = null;
    lastScrollRef.current = scroll;
    syncRef.current.sendScrollPosition(scroll.line, scroll.offset);
    scrollTimerRef.current = window.setTimeout(sendQueuedScroll, SCROLL_SEND_INTERVAL_MS);
  }, []);

  const followScroll = useCallback((entry, transpose, reader, lines) => {
    announceSong(entry, transpose);
    const anchor = getReaderScrollAnchor(reader, lines);
    if (!anchor) return;
    const next = { line: anchor.lineIndex, offset: anchor.offset };
    // Compare with what will go out next, not only what went out last, so a
    // scroll that returns to the sent place cancels a stale queued one.
    if (sameScrollAnchor(next, queuedScrollRef.current ?? lastScrollRef.current)) return;
    queuedScrollRef.current = next;
    if (!scrollTimerRef.current) sendQueuedScroll();
  }, [announceSong, sendQueuedScroll]);

  /**
   * The player scrolled by hand or by auto-scroll: follow its visible entry
   * and the lyric line at the top of the reader.
   * @param {StageEntry} entry the entry at the top of the reader
   * @param {number} transpose that entry's key change
   * @param {Element} reader the scrolling element
   * @param {Element[]} lines the entry's lyric lines
   */
  const announceScroll = useCallback((entry, transpose, reader, lines) => {
    if (!entry || performance.now() < holdUntilRef.current) return;
    followScroll(entry, transpose, reader, lines);
  }, [followScroll]);

  /** A scroll ended (scrollend): any jump has landed, so say where. */
  const announceScrollEnd = useCallback((entry, transpose, reader, lines) => {
    holdUntilRef.current = 0;
    if (entry) followScroll(entry, transpose, reader, lines);
  }, [followScroll]);

  return useMemo(() => ({
    connected: sync.connected,
    announceSong,
    announceJump,
    announceTranspose,
    announceScroll,
    announceScrollEnd,
  }), [sync.connected, announceSong, announceJump, announceTranspose, announceScroll, announceScrollEnd]);
}
