import { useEffect, useRef, useState } from 'react';

const MAX_SCROLL_BUFFERED_BYTES = 16 * 1024;

function relayBaseURL() {
  const configuredURL = import.meta.env.VITE_STAGE_RELAY_URL;
  if (configuredURL) return configuredURL.replace(/\/+$/, '');
  const url = new URL(window.location.href);
  if (url.port === '5173') url.port = '8080';
  return url.origin;
}

export function getGigPackURL() {
  const configuredURL = import.meta.env.VITE_STAGE_GIG_PACK_URL;
  return configuredURL || `${relayBaseURL()}/api/stage/gig-pack`;
}

function getWebSocketURL() {
  const url = new URL(`${relayBaseURL()}/ws`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

/**
 * Live sync with the Stage Relay.
 * @param {(state: object) => void} onStateUpdate called for every relay state
 * @param {(send: (message: object) => void) => void} [onOpen] called each time
 *   a connection opens, so a leader can re-announce its position after the
 *   relay restarts or the phone reconnects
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
        const message = pendingRef.current.SCROLL_POSITION;
        if (!message || !socket || socket.readyState !== WebSocket.OPEN) return;
        if (socket.bufferedAmount > MAX_SCROLL_BUFFERED_BYTES) {
          scheduleScrollFlush();
          return;
        }
        try {
          socket.send(JSON.stringify(message));
          delete pendingRef.current.SCROLL_POSITION;
        } catch {
          socket.close();
        }
      }, 16);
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

      const socket = new WebSocket(getWebSocketURL());
      socketRef.current = socket;
      socket.onopen = () => {
        if (disposed || socketRef.current !== socket) return socket.close();
        reconnectAttempt = 0;
        setConnected(true);
        const pending = Object.values(pendingRef.current);
        pendingRef.current = {};
        for (const message of pending) {
          try {
            socket.send(JSON.stringify(message));
          } catch {
            pendingRef.current[message.type] = message;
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
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'STATE_UPDATE') callbackRef.current(message);
        } catch (error) {
          console.warn('Ignoring an invalid Stage View sync message:', error);
        }
      };
      socket.onclose = () => {
        const wasCurrentSocket = socketRef.current === socket;
        if (!wasCurrentSocket) return;
        socketRef.current = null;
        setConnected(false);
        if (disposed || !navigator.onLine) return;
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
          pendingRef.current[message.type] = message;
          scheduleScrollFlush();
          return false;
        }
        try {
          socket.send(JSON.stringify(message));
          if (message.type === 'SCROLL_POSITION') delete pendingRef.current[message.type];
          return true;
        } catch {
          pendingRef.current[message.type] = message;
          return false;
        }
      }
      pendingRef.current[message.type] = message;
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
