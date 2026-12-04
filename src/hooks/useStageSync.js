import { useEffect, useRef, useState } from 'react';
import { getAdminTokenFor, getApiBase } from '../api/adminClient';
import { gigPackURL, liveSyncURL, messagesToSend, queueLiveMessage, shouldReconnect } from '../utils/stageLive';

const MAX_SCROLL_BUFFERED_BYTES = 16 * 1024;

// Where live sync and gig packs come from: VITE_STAGE_RELAY_URL if set, else
// the API. On the hosted app that is this site (its Worker passes /api on to
// the API); at a venue it is the hotspot relay, which serves the app too.
function stageBaseURL() {
  const configuredURL = import.meta.env.VITE_STAGE_RELAY_URL;
  if (configuredURL) return configuredURL.replace(/\/+$/, '');
  return getApiBase() || window.location.origin;
}

/**
 * @param {string} [setlistId] the gig to download; omit for the band's newest
 * @returns {string}
 */
export function getGigPackURL(setlistId) {
  const configuredURL = import.meta.env.VITE_STAGE_GIG_PACK_URL;
  return configuredURL || gigPackURL(stageBaseURL(), setlistId);
}

/**
 * Live sync: on the hosted app with the band's other devices, at a venue
 * with the hotspot relay.
 * @param {(state: object) => void} onStateUpdate called for every live state
 * @param {(send: (message: object) => void) => void} [onOpen] called each time
 *   a connection opens, so a leader can re-announce its position after the
 *   server restarts or the phone reconnects
 */
export default function useStageSync(onStateUpdate, onOpen) {
  const [connected, setConnected] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const socketRef = useRef(null);
  const callbackRef = useRef(onStateUpdate);
  const openCallbackRef = useRef(onOpen);
  const pendingRef = useRef({});
  const sendRef = useRef(() => false);

  callbackRef.current = onStateUpdate;
  openCallbackRef.current = onOpen;

  useEffect(() => {
    let disposed = false;
    let reconnectTimer;
    let scrollFlushTimer;
    let reconnectAttempt = 0;
    // Back off when no relay answers (cloud mode, or the hotspot phone is
    // off) instead of retrying every few seconds forever and draining battery.
    const delays = [1000, 2000, 5000, 10000, 20000, 30000];

    function scheduleScrollFlush() {
      if (scrollFlushTimer) return;
      scrollFlushTimer = window.setTimeout(() => {
        scrollFlushTimer = undefined;
        const socket = socketRef.current;
        const message = pendingRef.current.SCROLL_POSITION?.message;
        if (!message || !socket || socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > MAX_SCROLL_BUFFERED_BYTES) {
          scheduleScrollFlush();
          return;
        }
        try {
          socket.send(JSON.stringify(message));
          forgetPending('SCROLL_POSITION');
        } catch {
          socket.close();
        }
      }, 16);
    }

    function forgetPending(type) {
      const { [type]: _sent, ...others } = pendingRef.current;
      pendingRef.current = others;
    }

    function queuePending(message) {
      pendingRef.current = queueLiveMessage(pendingRef.current, message, Date.now());
    }

    function connect() {
      if (disposed || !navigator.onLine) {
        setConnected(false);
        return;
      }
      const currentSocket = socketRef.current;
      if (currentSocket && (
        currentSocket.readyState === WebSocket.CONNECTING ||
        currentSocket.readyState === WebSocket.OPEN
      )) return;

      const url = liveSyncURL(stageBaseURL());
      const socket = new WebSocket(url);
      socketRef.current = socket;
      // Both servers send the current state as soon as they accept a device,
      // so the first state (not the open socket) proves the sign-in worked.
      let accepted = false;
      socket.onopen = () => {
        if (disposed || socketRef.current !== socket) return socket.close();
        // A WebSocket cannot carry the Authorization header, so the first
        // message signs in. The relay ignores it. Messages sent after it wait
        // in order until the server has checked it.
        const token = getAdminTokenFor(url);
        if (token) {
          try {
            socket.send(JSON.stringify({ type: 'AUTH', token }));
          } catch {
            socket.close();
            return;
          }
        }
        const pending = messagesToSend(pendingRef.current, Date.now());
        pendingRef.current = {};
        for (const message of pending) {
          try {
            socket.send(JSON.stringify(message));
          } catch {
            queuePending(message);
            socket.close();
            return;
          }
        }
        try {
          openCallbackRef.current?.((message) => socket.send(JSON.stringify(message)));
        } catch (error) {
          console.warn('Could not announce the Stage View position to the relay:', error);
        }
      };
      socket.onmessage = (event) => {
        if (!accepted && socketRef.current === socket) {
          accepted = true;
          reconnectAttempt = 0;
          setConnected(true);
        }
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'STATE_UPDATE') callbackRef.current(message);
        } catch (error) {
          console.warn('Ignoring an invalid Stage View sync message:', error);
        }
      };
      socket.onclose = (event) => {
        const wasCurrentSocket = socketRef.current === socket;
        if (!wasCurrentSocket) return;
        socketRef.current = null;
        setConnected(false);
        if (disposed || !navigator.onLine) return;
        // An expired sign-in stays expired (the gig download tells the
        // member), so no retry loop. Coming back to the page tries once more,
        // in case they signed in again in another tab.
        if (!shouldReconnect(event.code)) return;
        const delay = delays[Math.min(reconnectAttempt, delays.length - 1)];
        reconnectAttempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      };
      socket.onerror = () => socket.close();
    }

    function handleOnline() {
      setOnline(true);
      window.clearTimeout(reconnectTimer);
      reconnectAttempt = 0;
      const currentSocket = socketRef.current;
      if (currentSocket && currentSocket.readyState !== WebSocket.CLOSED) currentSocket.close();
      socketRef.current = null;
      connect();
    }

    function handleOffline() {
      setOnline(false);
      setConnected(false);
      window.clearTimeout(reconnectTimer);
      socketRef.current?.close();
      socketRef.current = null;
    }

    // A phone that was locked mid-song comes back without waiting out the
    // backoff delay.
    function handleVisibilityChange() {
      if (document.visibilityState !== 'visible' || !navigator.onLine) return;
      const currentSocket = socketRef.current;
      if (currentSocket && currentSocket.readyState === WebSocket.OPEN) return;
      window.clearTimeout(reconnectTimer);
      reconnectAttempt = 0;
      connect();
    }

    sendRef.current = (message) => {
      const socket = socketRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        if (message.type === 'SCROLL_POSITION' && socket.bufferedAmount > MAX_SCROLL_BUFFERED_BYTES) {
          queuePending(message);
          scheduleScrollFlush();
          return false;
        }
        try {
          socket.send(JSON.stringify(message));
          // A scroll still waiting is now stale: the newer one went out, or
          // it belonged to the song this one replaces.
          if (message.type === 'SCROLL_POSITION' || message.type === 'CHANGE_SONG') forgetPending('SCROLL_POSITION');
          return true;
        } catch {
          queuePending(message);
          return false;
        }
      }
      queuePending(message);
      return false;
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    connect();

    return () => {
      disposed = true;
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(scrollFlushTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      sendRef.current = () => false;
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, []);

  return {
    connected,
    online,
    clearPending: () => { pendingRef.current = {}; },
    sendChangeSong: (setlistId, songId, categoryId = '', transpose = 0) => sendRef.current({
      type: 'CHANGE_SONG',
      setlistId,
      songId,
      categoryId,
      transpose,
    }),
    sendTranspose: (transpose) => sendRef.current({ type: 'TRANSPOSE', transpose }),
    sendAutoScroll: (autoScroll, scrollSpeed) => sendRef.current({
      type: 'AUTO_SCROLL',
      autoScroll,
      scrollSpeed,
    }),
    sendScrollPosition: (scrollLine, scrollOffset) => sendRef.current({
      type: 'SCROLL_POSITION',
      scrollLine,
      scrollOffset,
    }),
  };
}
