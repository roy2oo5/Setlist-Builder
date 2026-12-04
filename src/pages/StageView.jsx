import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { isChordSymbol, keyPrefersFlats, parseChordProLine, transposeContent, transposeKey } from '../utils/chordPro';
import { downloadGigPack } from '../utils/gigPack';
import { clampTranspose, followerTransposeUpdate, songTransposeOf, withSongTranspose } from '../utils/gigTranspose';
import {
  loadDeviceSettings,
  loadGigPack,
  loadGigTransposes,
  loadLastPosition,
  saveDeviceSettings,
  saveGigPack,
  saveGigTransposes,
  saveLastPosition,
} from '../db/stageStore';
import useStageSync, { getGigPackURL } from '../hooks/useStageSync';
import { adminRequest, clearAdminToken, getAdminAuthHeaders, getAdminUser } from '../api/adminClient';
import { APP_NAME } from '../brand';
import { overrideHeadTags } from '../utils/headOverrides';
import { queueNoticeForNextPage } from '../utils/noticeStore';
import { applyReaderScrollAnchor, getReaderScrollAnchor } from '../utils/scrollAnchor';
import { packRefreshFor, RETRY_CONTENT_REFRESH } from '../utils/stageLive';
import './stage-view.css';

// Saving several songs in a row sends several changes; download once.
const CONTENT_REFRESH_DELAY_MS = 400;
// After a failed download of an Admin's change, wait this long to retry.
const CONTENT_RETRY_DELAY_MS = 5000;
// A leader switching gigs repeats its state with every scroll update; fetch
// the new gig once while it downloads.
const SETLIST_SWITCH_RETRY_MS = 15000;

// The browser bar color in index.html, restored when Stage View closes.
const APP_THEME_COLOR = '#5a4637';

// index.html's install tags are the console's. While Stage View is open they
// point at its own manifest, icon (the light one) and home screen name, so
// "Add to Home Screen" here installs an app that opens straight to the stage.
const STAGE_INSTALL_TAGS = [
  { selector: 'link[rel="manifest"]', attribute: 'href', value: '/stage-manifest.json' },
  { selector: 'link[rel="apple-touch-icon"]', attribute: 'href', value: '/icons/stage-apple-touch-icon.png' },
  { selector: 'meta[name="apple-mobile-web-app-title"]', attribute: 'content', value: 'Stage View' },
];

const defaultSettings = {
  role: 'follower',
  freeBrowse: false,
  theme: 'light',
  viewMode: 'musician',
  fontScale: 1,
  autoScroll: false,
  scrollSpeed: 1,
  dismissedIOSPrompt: false,
};

function getSetlistEntries(pack) {
  if (!pack?.setlist) return [];
  const songsById = new Map((pack.songs || []).map((song) => [song.id, song]));
  return (pack.setlist.categories || []).flatMap((category, categoryIndex) =>
    (category.songIds || []).map((songId, songIndex) => {
      const song = songsById.get(songId);
      return song ? {
        category,
        categoryIndex,
        key: `${category.id}:${songId}:${songIndex}`,
        song,
        songIndex,
      } : null;
    }).filter(Boolean)
  );
}

function getChordLineSegments(line) {
  const segments = [];
  let pendingChords = [];
  parseChordProLine(line).forEach((token) => {
    if (token.chord) {
      pendingChords.push(token.chord);
      return;
    }
    if (!token.lyric) return;

    const leadingWhitespace = /^\s+/.exec(token.lyric);
    if (pendingChords.length && leadingWhitespace && token.lyric.trim()) {
      segments.push({ chord: pendingChords.join(' '), lyric: '\u00a0' });
      pendingChords = [];
      segments.push({ chord: '', lyric: token.lyric });
      return;
    }
    segments.push({ chord: pendingChords.join(' '), lyric: token.lyric });
    pendingChords = [];
  });
  if (pendingChords.length) segments.push({ chord: pendingChords.join(' '), lyric: '\u00a0' });
  if (segments.length === 0) segments.push({ chord: '', lyric: '\u00a0' });
  return segments;
}

const STATUS_TOAST_MS = 6000;

function parseLyricLines(content) {
  return (content || '').replace(/\r\n/g, '\n').split('\n').map((line) => {
    const trimmed = line.trim();
    const braceSection = /^\{([^{}]+)\}$/.exec(trimmed);
    // Lyrics pasted from the web often mark sections as [Chorus] or [Verse 1].
    const bracketSection = /^\[([^\]]+)\]$/.exec(trimmed);
    if (braceSection) return { kind: 'section', text: braceSection[1] };
    if (bracketSection && !isChordSymbol(bracketSection[1].trim())) return { kind: 'section', text: bracketSection[1] };
    if (!trimmed) return { kind: 'blank' };
    return { kind: 'line', segments: getChordLineSegments(line) };
  });
}

// Memoized so leader scroll messages, toasts and drawers do not re-parse and
// re-render the whole song on every update.
const ChordLyrics = memo(function ChordLyrics({ content, transpose, preferFlats, viewMode, fontScale }) {
  const lines = useMemo(
    () => parseLyricLines(transposeContent(content || '', transpose, { preferFlats })),
    [content, transpose, preferFlats],
  );
  const chordClass = viewMode === 'vocalist' ? 'offline-stage-chord offline-stage-chord--hidden' : 'offline-stage-chord';
  return (
    <div className="offline-stage-lyrics" style={{ fontSize: `${fontScale}em` }}>
      {lines.map((line, lineIndex) => {
        if (line.kind === 'section') return <h2 className="offline-stage-section" key={lineIndex}>{line.text}</h2>;
        if (line.kind === 'blank') return <div aria-hidden="true" className="offline-stage-line offline-stage-line--blank" key={lineIndex} />;
        return (
          <div className="offline-stage-line" key={lineIndex}>
            {line.segments.map((segment, segmentIndex) => (
              <span className="offline-stage-token" key={segmentIndex}>
                <span className={chordClass}>{segment.chord || '\u00a0'}</span>
                <span className="offline-stage-text">{segment.lyric || '\u00a0'}</span>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
});

function resolveEntry(entries, position) {
  if (!entries.length) return null;
  if (!position?.songId) return entries[0];
  return entries.find((entry) => entry.song.id === position.songId && entry.category.id === position.categoryId) ||
    entries.find((entry) => entry.song.id === position.songId) ||
    entries[0];
}

// Finds the leader's song. A song can appear twice (e.g. a reprise in the
// Encore), so prefer the occurrence the leader named, then the one this
// device is already in, then the first. Returns null if the song is absent.
function findRemoteEntry(entries, remoteState, currentCategoryId) {
  const matches = entries.filter((entry) => entry.song.id === remoteState?.songId);
  return matches.find((entry) => entry.category.id === remoteState.categoryId) ||
    matches.find((entry) => entry.category.id === currentCategoryId) ||
    matches[0] ||
    null;
}

function isIOSBrowser() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export default function StageView() {
  const isBandMember = getAdminUser()?.role === 'member';
  const [settings, setSettings] = useState(() => ({
    ...defaultSettings,
    ...loadDeviceSettings(),
    ...(isBandMember ? { role: 'follower' } : {}),
  }));
  const [pack, setPack] = useState(null);
  const [entries, setEntries] = useState([]);
  const [activeSongId, setActiveSongId] = useState('');
  const [activeCategoryId, setActiveCategoryId] = useState('');
  const [leaderState, setLeaderState] = useState(null);
  // Key changes for this gig only: song id to semitones. They never touch the
  // song in the library or other setlists.
  const [gigTransposes, setGigTransposes] = useState({});
  const [setupOpen, setSetupOpen] = useState(false);
  // Phones keep chords, text size and key behind the Aa button, so the
  // lyrics get the screen.
  const [displayOpen, setDisplayOpen] = useState(false);
  const [categoryDrawerOpen, setCategoryDrawerOpen] = useState(false);
  const [songSearch, setSongSearch] = useState('');
  const [loadingPack, setLoadingPack] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [iosPromptVisible, setIOSPromptVisible] = useState(() => (
    isIOSBrowser() &&
    !navigator.standalone &&
    !window.matchMedia('(display-mode: standalone)').matches &&
    !loadDeviceSettings().dismissedIOSPrompt
  ));
  const fileInputRef = useRef(null);
  const controlsRef = useRef(null);
  const displayToggleRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const wakeLockRef = useRef(null);
  const wakeVideoRef = useRef(null);
  const videoStreamRef = useRef(null);
  const suppressScrollUntilRef = useRef(0);
  const scrollLinesRef = useRef([]);
  const pendingRemoteScrollRef = useRef(null);
  const remoteScrollFrameRef = useRef(0);
  const renderedSongIdRef = useRef('');

  const entriesFromPack = useMemo(() => getSetlistEntries(pack), [pack]);
  const searchQuery = songSearch.trim().toLowerCase();
  const matchingEntries = searchQuery
    ? entries.filter(({ song }) => `${song.title || ''} ${song.artist || ''}`.toLowerCase().includes(searchQuery))
    : entries;
  // Match on category too, so a song repeated in an Encore can be navigated.
  const currentEntry = resolveEntry(entries, { songId: activeSongId, categoryId: activeCategoryId });
  const currentIndex = currentEntry ? entries.indexOf(currentEntry) : -1;
  const currentTranspose = currentEntry ? songTransposeOf(gigTransposes, currentEntry.song.id) : 0;

  // Refs give websocket and fetch callbacks the latest values without
  // re-subscribing them on every render.
  const packRef = useRef(null);
  const settingsRef = useRef(settings);
  const positionRef = useRef({ songId: '', categoryId: '' });
  const latestRemoteRef = useRef(null);
  const lastRemoteRef = useRef(null);
  const gigTransposesRef = useRef(gigTransposes);
  const lastRefreshRef = useRef({ setlistId: '', at: 0 });
  // The live content version last seen (undefined until the first update).
  const seenContentVersionRef = useRef(undefined);
  const contentRefreshTimerRef = useRef(0);
  const lastContentFailureRef = useRef(0);
  // Numbers gig downloads, and remembers the newest one applied: a slow
  // older answer (the page's first download) cannot replace the leader's gig.
  const downloadCountRef = useRef(0);
  const appliedDownloadRef = useRef(0);
  packRef.current = pack;
  settingsRef.current = settings;
  positionRef.current = { songId: activeSongId, categoryId: activeCategoryId };
  gigTransposesRef.current = gigTransposes;

  function setSongTranspose(songId, semitones) {
    if (!songId) return;
    setGigTransposes((current) => withSongTranspose(current, songId, semitones));
  }
  const stageModeRef = useRef(null);
  stageModeRef.current = { role: settings.role, freeBrowse: settings.freeBrowse, songId: activeSongId };

  function scheduleRemoteScroll() {
    if (remoteScrollFrameRef.current) return;
    remoteScrollFrameRef.current = window.requestAnimationFrame(() => {
      remoteScrollFrameRef.current = 0;
      const position = pendingRemoteScrollRef.current;
      const mode = stageModeRef.current;
      const reader = scrollContainerRef.current;
      if (!position || position.songId !== mode.songId || mode.role !== 'follower' || mode.freeBrowse) return;
      applyReaderScrollAnchor(reader, scrollLinesRef.current, position);
    });
  }

  function applyRemoteState(remoteState, sourceEntries = entries) {
    const current = settingsRef.current;
    // The relay echoes the leader's own commands back. Applying them would
    // bounce the leader to an older song after two quick taps on Next.
    if (current.role === 'leader') return;
    const following = !current.freeBrowse;
    if (following && remoteState.songId) {
      const remoteEntry = findRemoteEntry(sourceEntries, remoteState, positionRef.current.categoryId);
      if (remoteEntry) {
        setActiveSongId(remoteEntry.song.id);
        setActiveCategoryId(remoteEntry.category.id);
      }
    }
    // The key belongs to the song the leader is on. A singer's own key for a
    // song holds until the leader changes that song's key.
    const previousRemote = lastRemoteRef.current;
    lastRemoteRef.current = { songId: remoteState.songId, transpose: remoteState.transpose };
    if (following) {
      const update = followerTransposeUpdate(previousRemote, remoteState, gigTransposesRef.current[remoteState.songId]);
      if (update !== undefined) setSongTranspose(remoteState.songId, update);
    }
    setSettings((previous) => {
      const autoScroll = typeof remoteState.autoScroll === 'boolean'
        ? remoteState.autoScroll
        : previous.autoScroll;
      const scrollSpeed = Number.isFinite(remoteState.scrollSpeed) && remoteState.scrollSpeed >= 0.5 && remoteState.scrollSpeed <= 3
        ? remoteState.scrollSpeed
        : previous.scrollSpeed;
      if (autoScroll === previous.autoScroll && scrollSpeed === previous.scrollSpeed) return previous;
      return { ...previous, autoScroll, scrollSpeed };
    });
    // Followers (leaders returned above) record the leader's scroll position
    // in a ref and apply it on the next animation frame, without a render.
    if (remoteState.songId && Number.isInteger(remoteState.scrollLine) && Number.isFinite(remoteState.scrollOffset)) {
      pendingRemoteScrollRef.current = {
        songId: remoteState.songId,
        line: remoteState.scrollLine,
        offset: Math.min(1, Math.max(0, remoteState.scrollOffset)),
      };
      if (following && remoteState.songId === positionRef.current.songId) scheduleRemoteScroll();
    }
  }

  const sync = useStageSync((remoteState) => {
    latestRemoteRef.current = remoteState;
    setLeaderState((current) => {
      if (
        current?.setlistId === remoteState.setlistId &&
        current?.songId === remoteState.songId &&
        current?.categoryId === remoteState.categoryId &&
        current?.transpose === remoteState.transpose &&
        current?.autoScroll === remoteState.autoScroll &&
        current?.scrollSpeed === remoteState.scrollSpeed
      ) return current;
      return remoteState;
    });
    const refresh = packRefreshFor({
      packSetlistId: packRef.current?.setlist?.id || '',
      seenContentVersion: seenContentVersionRef.current,
    }, remoteState);
    seenContentVersionRef.current = remoteState.contentVersion || 0;
    if (refresh?.switchSetlist) {
      // The leader opened another gig. A waiting edit download for the old
      // one would undo the switch, so it is dropped (the new gig is fresh).
      window.clearTimeout(contentRefreshTimerRef.current);
      // Download it once, not on every message (scrolling sends several per
      // second) while it downloads. applyPack then moves to the leader's song.
      const last = lastRefreshRef.current;
      if (last.setlistId !== refresh.setlistId || Date.now() - last.at >= SETLIST_SWITCH_RETRY_MS) {
        lastRefreshRef.current = { setlistId: refresh.setlistId, at: Date.now() };
        void refreshPack(false, refresh.setlistId).catch(() => {});
      }
    } else if (refresh) {
      // An Admin saved a song or setlist: download this gig again. After a
      // failure, a later update tries again, at most once per retry delay.
      window.clearTimeout(contentRefreshTimerRef.current);
      const delay = Math.max(CONTENT_REFRESH_DELAY_MS, lastContentFailureRef.current + CONTENT_RETRY_DELAY_MS - Date.now());
      contentRefreshTimerRef.current = window.setTimeout(() => {
        // The gig this device holds now, not when the change was announced.
        void refreshPack(false, packRef.current?.setlist?.id || refresh.setlistId).catch(() => {
          lastContentFailureRef.current = Date.now();
          seenContentVersionRef.current = RETRY_CONTENT_REFRESH;
        });
      }, delay);
    }
    // Follow whatever this gig can show, even while the leader's gig is
    // still downloading (or cannot be): a song can be in both gigs.
    applyRemoteState(remoteState);
  }, (send) => {
    // The leader ignores relay echoes, so after the relay restarts (back on
    // song 1) or this phone reconnects, tell the band where the leader is.
    const current = settingsRef.current;
    const setlistId = packRef.current?.setlist?.id;
    const { songId, categoryId } = positionRef.current;
    if (current.role !== 'leader' || !setlistId || !songId) return;
    const transpose = songTransposeOf(gigTransposesRef.current, songId);
    send({ type: 'CHANGE_SONG', setlistId, songId, categoryId, transpose });
    send({ type: 'AUTO_SCROLL', autoScroll: current.autoScroll, scrollSpeed: current.scrollSpeed });
  });

  // Shows the pack, then saves it for offline use. Showing first keeps the
  // order of two quick downloads, and shows lyrics even if saving fails.
  const applyPack = useCallback(async (nextPack) => {
    const nextSetlistId = nextPack.setlist?.id || '';
    const sameSetlist = packRef.current?.setlist?.id === nextSetlistId;
    const nextEntries = getSetlistEntries(nextPack);
    const remote = latestRemoteRef.current;
    const followRemote = settingsRef.current.role === 'follower' && !settingsRef.current.freeBrowse &&
      remote?.setlistId === nextSetlistId && Boolean(remote.songId);
    // Keep the device where it is: follow the leader if they are on this gig,
    // stay on the current song for a refresh of the same gig, and otherwise
    // resume where this device last was.
    const position = followRemote
      ? { songId: remote.songId, categoryId: remote.categoryId || '' }
      : sameSetlist ? positionRef.current : loadLastPosition(nextSetlistId);
    const entry = resolveEntry(nextEntries, position);
    packRef.current = nextPack;
    setPack(nextPack);
    setEntries(nextEntries);
    setActiveSongId(entry?.song.id || '');
    setActiveCategoryId(entry?.category.id || '');
    if (!sameSetlist) {
      // Each gig has its own key changes; load the ones saved for this one.
      let transposes = loadGigTransposes(nextSetlistId);
      if (followRemote) {
        const update = followerTransposeUpdate(null, remote, transposes[remote.songId]);
        if (update !== undefined) transposes = withSongTranspose(transposes, remote.songId, update);
        lastRemoteRef.current = { songId: remote.songId, transpose: remote.transpose };
      }
      gigTransposesRef.current = transposes;
      setGigTransposes(transposes);
      setLeaderState((current) => (current?.setlistId === nextSetlistId ? current : {
        type: 'STATE_UPDATE',
        setlistId: nextSetlistId,
        songId: entry?.song.id || '',
        categoryId: entry?.category.id || '',
        transpose: songTransposeOf(transposes, entry?.song.id),
        updatedAt: Math.floor(Date.now() / 1000),
      }));
    }
    return saveGigPack(nextPack);
  }, []);

  // setlistId asks for that gig (the one the leader is on); without it the
  // server sends the band's newest.
  const refreshPack = useCallback(async (showFeedback = true, setlistId = '') => {
    if (showFeedback) setSyncing(true);
    downloadCountRef.current += 1;
    const download = downloadCountRef.current;
    try {
      const gigPackURL = getGigPackURL(setlistId);
      const response = await fetch(gigPackURL, { cache: 'no-store', headers: getAdminAuthHeaders(gigPackURL) });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        const error = new Error(response.status === 401
          ? 'Your sign-in has expired. Ask your band leader for the team code and join again.'
          : result.error || `Gig sync failed (${response.status}).`);
        error.status = response.status;
        throw error;
      }
      const nextPack = await response.json();
      if (!nextPack?.setlist?.id || !Array.isArray(nextPack.songs) || !Array.isArray(nextPack.setlist.categories)) {
        throw new Error('The relay sent an invalid gig pack; keeping the saved one.');
      }
      // A newer download (the leader switched gigs, or an Admin saved again)
      // already arrived: this older answer must not replace it.
      if (download < appliedDownloadRef.current) return packRef.current;
      appliedDownloadRef.current = download;
      const storedAs = await applyPack(nextPack);
      if (showFeedback) setStatusMessage(`Gig synced and saved to ${storedAs}.`);
      return nextPack;
    } catch (error) {
      // Background refreshes stay quiet, except an expired sign-in, which the
      // member must act on.
      if (showFeedback || error.status === 401) setStatusMessage(error.message);
      throw error;
    } finally {
      if (showFeedback) setSyncing(false);
    }
  }, [applyPack]);

  useEffect(() => {
    let active = true;
    loadGigPack()
      .then((cachedPack) => {
        if (active && cachedPack) {
          const cachedEntries = getSetlistEntries(cachedPack);
          const entry = resolveEntry(cachedEntries, loadLastPosition(cachedPack.setlist?.id));
          const transposes = loadGigTransposes(cachedPack.setlist?.id);
          packRef.current = cachedPack;
          gigTransposesRef.current = transposes;
          setPack(cachedPack);
          setGigTransposes(transposes);
          setEntries(cachedEntries);
          setActiveSongId(entry?.song.id || '');
          setActiveCategoryId(entry?.category.id || '');
        }
        if (active) {
          setLoadingPack(false);
          refreshPack(false).catch(() => {});
        }
      })
      .catch((error) => console.warn('Could not load the offline gig pack:', error))
      .finally(() => {
        if (active) setLoadingPack(false);
      });
    return () => { active = false; };
  }, [refreshPack]);

  useEffect(() => {
    saveDeviceSettings(settings);
  }, [settings]);

  useEffect(() => {
    // index.html may have painted the page black before this loaded (dark
    // mode, no light flash); keep the page and browser bar in step with the
    // theme from here on.
    const root = document.documentElement;
    const previousBackground = root.style.background;
    root.style.background = settings.theme === 'dark' ? '#000' : '';
    const themeColor = document.querySelector('meta[name="theme-color"]');
    const previousThemeColor = themeColor?.content;
    if (themeColor) themeColor.content = settings.theme === 'dark' ? '#000000' : '#f7f4ed';
    return () => {
      // index.html may have painted black before this effect first ran, so
      // "previous" can be the stage's own dark value; fall back to the app's.
      root.style.background = previousBackground === '#000' || previousBackground === 'rgb(0, 0, 0)' ? '' : previousBackground;
      if (themeColor) themeColor.content = previousThemeColor === '#000000' ? APP_THEME_COLOR : previousThemeColor;
    };
  }, [settings.theme]);

  useEffect(() => {
    saveLastPosition(pack?.setlist?.id, { songId: activeSongId, categoryId: activeCategoryId });
  }, [pack?.setlist?.id, activeSongId, activeCategoryId]);

  // Stored per band and setlist, so a reload mid-gig keeps the keys and a
  // different gig starts from the written keys.
  useEffect(() => {
    saveGigTransposes(pack?.setlist?.id, gigTransposes);
  }, [pack?.setlist?.id, gigTransposes]);

  // The display panel covers the bottom of the lyrics: Escape or a tap
  // anywhere outside the controls puts it away.
  useEffect(() => {
    if (!displayOpen) return undefined;
    function handleKeyDown(event) {
      if (event.key !== 'Escape') return;
      setDisplayOpen(false);
      displayToggleRef.current?.focus();
    }
    function handlePointerDown(event) {
      if (!controlsRef.current?.contains(event.target)) setDisplayOpen(false);
    }
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [displayOpen]);

  useEffect(() => {
    if (!statusMessage) return undefined;
    const timer = window.setTimeout(() => setStatusMessage(''), STATUS_TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  // Only the leader auto-scrolls; followers mirror the leader's position.
  useEffect(() => {
    if (!settings.autoScroll || settings.role !== 'leader' || !scrollContainerRef.current) return undefined;
    const reader = scrollContainerRef.current;
    let frame = 0;
    let previousTime = 0;
    // Track the exact position ourselves: at slow speeds each frame moves
    // less than a pixel, and the browser rounds scrollTop back to a whole
    // pixel, so reading it back would leave auto-scroll stuck in place.
    let exactScrollTop = reader.scrollTop;
    const advance = (time) => {
      if (previousTime) {
        const elapsed = Math.min(time - previousTime, 50);
        const maxScrollTop = Math.max(0, reader.scrollHeight - reader.clientHeight);
        // The leader scrolled by hand: continue from where they left it.
        if (Math.abs(reader.scrollTop - exactScrollTop) > 2) exactScrollTop = reader.scrollTop;
        const nextScrollTop = Math.min(maxScrollTop, exactScrollTop + settings.scrollSpeed * elapsed / 35);
        if (nextScrollTop <= exactScrollTop) {
          frame = 0;
          return;
        }
        exactScrollTop = nextScrollTop;
        reader.scrollTop = nextScrollTop;
      }
      previousTime = time;
      frame = window.requestAnimationFrame(advance);
    };
    frame = window.requestAnimationFrame(advance);
    return () => window.cancelAnimationFrame(frame);
  }, [activeSongId, settings.autoScroll, settings.role, settings.scrollSpeed]);

  useLayoutEffect(() => {
    const reader = scrollContainerRef.current;
    if (!reader) return;
    const songChanged = renderedSongIdRef.current !== activeSongId;
    renderedSongIdRef.current = activeSongId;
    const lyrics = reader.querySelector('.offline-stage-lyrics');
    scrollLinesRef.current = lyrics ? Array.from(lyrics.children) : [];
    if (!activeSongId) return;

    const remotePosition = pendingRemoteScrollRef.current;
    if (
      settings.role === 'follower' &&
      !settings.freeBrowse &&
      remotePosition?.songId === activeSongId
    ) {
      suppressScrollUntilRef.current = performance.now() + 80;
      applyReaderScrollAnchor(reader, scrollLinesRef.current, remotePosition);
    } else if (songChanged) {
      suppressScrollUntilRef.current = performance.now() + 200;
      reader.scrollTop = 0;
    }
  }, [activeSongId, entries, settings.freeBrowse, settings.role]);

  useEffect(() => () => {
    if (remoteScrollFrameRef.current) {
      window.cancelAnimationFrame(remoteScrollFrameRef.current);
    }
    window.clearTimeout(contentRefreshTimerRef.current);
  }, []);

  useEffect(() => {
    const reader = scrollContainerRef.current;
    if (!reader || settings.role !== 'leader') return undefined;

    const sendPosition = () => {
      frame = 0;
      if (performance.now() < suppressScrollUntilRef.current) return;
      const anchor = getReaderScrollAnchor(reader, scrollLinesRef.current);
      if (anchor) sync.sendScrollPosition(anchor.lineIndex, anchor.offset);
    };
    const handleScroll = () => {
      if (performance.now() < suppressScrollUntilRef.current || frame) return;
      frame = window.requestAnimationFrame(sendPosition);
    };
    const handleScrollEnd = () => {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      sendPosition();
    };
    let frame = 0;
    reader.addEventListener('scroll', handleScroll, { passive: true });
    reader.addEventListener('scrollend', handleScrollEnd);
    return () => {
      reader.removeEventListener('scroll', handleScroll);
      reader.removeEventListener('scrollend', handleScrollEnd);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [settings.role, activeSongId]);

  useEffect(() => {
    let disposed = false;
    async function requestWakeLock() {
      if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
      try {
        const wakeLock = await navigator.wakeLock.request('screen');
        if (disposed) {
          await wakeLock.release();
          return;
        }
        wakeLockRef.current = wakeLock;
        wakeLockRef.current.addEventListener('release', () => {
          wakeLockRef.current = null;
        });
      } catch (error) {
        if (!disposed) console.info('Screen Wake Lock is unavailable:', error.message);
      }
    }
    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') void requestWakeLock();
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    void requestWakeLock();
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void wakeLockRef.current?.release();
      wakeLockRef.current = null;
    };
  }, []);

  // The service worker that keeps Stage View working offline is registered
  // for the whole app in main.jsx.
  useEffect(() => overrideHeadTags(document, STAGE_INSTALL_TAGS), []);

  useEffect(() => {
    function activateVideoWakeFallback() {
      const video = wakeVideoRef.current;
      if (!video || videoStreamRef.current || !HTMLCanvasElement.prototype.captureStream) return;
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d');
      context?.fillRect(0, 0, 1, 1);
      videoStreamRef.current = canvas.captureStream(1);
      video.srcObject = videoStreamRef.current;
      video.play().catch((error) => console.info('iOS video wake fallback is unavailable:', error.message));
    }
    document.addEventListener('pointerdown', activateVideoWakeFallback, { once: true });
    return () => {
      document.removeEventListener('pointerdown', activateVideoWakeFallback);
      videoStreamRef.current?.getTracks().forEach((track) => track.stop());
      videoStreamRef.current = null;
    };
  }, []);

  useEffect(() => {
    setEntries(entriesFromPack);
    if (!entriesFromPack.length) {
      setActiveSongId('');
      setActiveCategoryId('');
      return;
    }
    const activeExists = entriesFromPack.some((entry) => entry.song.id === activeSongId);
    if (!activeExists) {
      setActiveSongId(entriesFromPack[0].song.id);
      setActiveCategoryId(entriesFromPack[0].category.id);
    }
  }, [entriesFromPack, activeSongId]);

  const updateSetting = (key, value) => setSettings((current) => ({ ...current, [key]: value }));

  function navigateToEntry(entry, { fromRemote = false } = {}) {
    if (!entry) return;
    setActiveSongId(entry.song.id);
    setActiveCategoryId(entry.category.id);
    setCategoryDrawerOpen(false);
    if (!fromRemote && settings.role === 'leader') {
      // Send the new song's own key with it, so followers switch atomically.
      sync.sendChangeSong(pack?.setlist?.id || '', entry.song.id, entry.category.id,
        songTransposeOf(gigTransposes, entry.song.id));
    } else if (!fromRemote && settings.role === 'follower') {
      setSettings((current) => ({ ...current, freeBrowse: true }));
    }
  }

  function navigateBy(offset) {
    if (currentIndex < 0) return;
    const nextEntry = entries[currentIndex + offset];
    if (nextEntry) navigateToEntry(nextEntry);
  }

  // Changes the key of the current song for this gig only.
  function changeTranspose(delta) {
    if (!currentEntry) return;
    const nextTranspose = clampTranspose(currentTranspose + delta);
    if (nextTranspose === currentTranspose) return;
    setSongTranspose(currentEntry.song.id, nextTranspose);
    if (settings.role === 'leader') sync.sendTranspose(nextTranspose);
  }

  function changeAutoScroll(autoScroll) {
    updateSetting('autoScroll', autoScroll);
    if (settings.role === 'leader') {
      sync.sendAutoScroll(autoScroll, settings.scrollSpeed);
      if (!autoScroll && scrollContainerRef.current) {
        const anchor = getReaderScrollAnchor(scrollContainerRef.current, scrollLinesRef.current);
        if (anchor) sync.sendScrollPosition(anchor.lineIndex, anchor.offset);
      }
    }
  }

  function changeScrollSpeed(scrollSpeed) {
    updateSetting('scrollSpeed', scrollSpeed);
    if (settings.role === 'leader') sync.sendAutoScroll(settings.autoScroll, scrollSpeed);
  }

  function chooseRole(role) {
    updateSetting('role', role);
    if (role === 'leader' && currentEntry) {
      sync.sendChangeSong(pack?.setlist?.id || '', currentEntry.song.id, currentEntry.category.id, currentTranspose);
      sync.sendAutoScroll(settings.autoScroll, settings.scrollSpeed);
      updateSetting('freeBrowse', false);
    } else {
      sync.clearPending();
      if (!leaderState?.songId) return;
      updateSetting('freeBrowse', false);
      const leaderEntry = findRemoteEntry(entries, leaderState, activeCategoryId);
      followLeaderNow(leaderEntry);
    }
  }

  function returnToLeaderSync() {
    updateSetting('freeBrowse', false);
    if (!leaderState?.songId) return;
    followLeaderNow(findRemoteEntry(entries, leaderState, activeCategoryId));
  }

  // Jumps to the leader's song and takes the leader's key for it.
  function followLeaderNow(leaderEntry) {
    if (!leaderEntry) return;
    setActiveSongId(leaderEntry.song.id);
    setActiveCategoryId(leaderEntry.category.id);
    if (Number.isFinite(leaderState?.transpose)) setSongTranspose(leaderEntry.song.id, leaderState.transpose);
  }

  async function importGigPack(file) {
    if (!file) return;
    try {
      const importedPack = JSON.parse(await file.text());
      if (!importedPack?.setlist?.id || !Array.isArray(importedPack.setlist.categories) || !Array.isArray(importedPack.songs)) {
        throw new Error(`This file is not a valid ${APP_NAME} gig pack.`);
      }
      try {
        const gigPackURL = getGigPackURL();
        const response = await fetch(gigPackURL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getAdminAuthHeaders(gigPackURL),
          },
          body: JSON.stringify(importedPack),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.error || `Relay rejected the gig pack (${response.status}).`);
        }
        await applyPack(await response.json());
        setStatusMessage('Gig pack imported, cached, and sent to the local relay.');
      } catch (relayError) {
        const storedAs = await applyPack(importedPack);
        setStatusMessage(`Gig pack imported to this device (${storedAs}); local relay was unavailable.`);
        console.info('Gig pack remains local because relay import failed:', relayError.message);
      }
      setSetupOpen(false);
    } catch (error) {
      setStatusMessage(error.message);
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function dismissIOSPrompt() {
    setIOSPromptVisible(false);
    updateSetting('dismissedIOSPrompt', true);
  }

  async function signOut() {
    try {
      await adminRequest('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      queueNoticeForNextPage(`You are signed out on this device, but the server could not end the session. ${error.message}`);
    } finally {
      clearAdminToken();
      window.location.assign('/admin/login');
    }
  }

  const currentSong = currentEntry?.song;
  const currentKey = currentSong?.defaultKey
    ? transposeKey(currentSong.defaultKey, currentTranspose)
    : '-';
  // Spell chords for the key being played (Bb, not A#, in F).
  const preferFlats = currentSong?.defaultKey ? keyPrefersFlats(currentKey) : undefined;
  // Nothing to follow without a live connection, unless this device is
  // browsing on its own and needs the way back.
  const showFollowToggle = settings.role === 'follower' && (sync.connected || settings.freeBrowse);

  return (
    <main className={`offline-stage${settings.theme === 'dark' ? ' offline-stage--dark' : ''}`}>
      <video aria-hidden="true" className="offline-stage-wake-video" muted playsInline ref={wakeVideoRef} />
      {iosPromptVisible && (
        <aside className="offline-stage-ios-prompt">
          <span>On iPhone: Tap Share → Add to Home Screen before syncing so offline songs stay saved.</span>
          <button aria-label="Dismiss iPhone setup tip" onClick={dismissIOSPrompt} type="button">×</button>
        </aside>
      )}
      <header className="offline-stage-topbar">
        <div className="offline-stage-brand">
          <span className={`offline-stage-status ${sync.connected ? 'is-live' : 'is-solo'}`} title={sync.connected ? 'Live synced' : 'Offline solo'} />
          <div>
            <strong>{pack?.setlist?.gigName || 'Stage View'}</strong>
            <small>{currentEntry ? `${currentEntry.category.name} · ${currentIndex + 1}/${entries.length}` : 'No gig loaded'}</small>
          </div>
        </div>
        <div className="offline-stage-top-actions">
          {!isBandMember && <>
            <label className="offline-stage-role">
              <span>Role</span>
              <select aria-label="Stage role" onChange={(event) => chooseRole(event.target.value)} value={settings.role}>
                <option value="leader">Leader</option>
                <option value="follower">Follower</option>
              </select>
            </label>
            <button aria-label="Open gig setup and sync" className="offline-stage-icon-button" onClick={() => setSetupOpen(true)} type="button">⚙</button>
          </>}
          {/* Everyone, members included, can dim the screen for a dark stage;
              the setup drawer that also holds this setting is leader-only. */}
          <button
            aria-pressed={settings.theme === 'dark'}
            className="offline-stage-icon-button offline-stage-theme-button"
            onClick={() => updateSetting('theme', settings.theme === 'dark' ? 'light' : 'dark')}
            title="Dark stage mode"
            type="button"
          >
            Dark
          </button>
          <button aria-label="Browse songs and categories" className="offline-stage-icon-button" onClick={() => { setSongSearch(''); setCategoryDrawerOpen(true); }} type="button">☷</button>
          {isBandMember && <button className="offline-stage-logout-button" onClick={signOut} type="button">Log out</button>}
        </div>
      </header>

      {iosPromptVisible && <div className="offline-stage-prompt-spacer" />}

      <section className="offline-stage-current">
        {!currentSong ? (
          <div className="offline-stage-empty">
            <h1>{loadingPack ? 'Loading saved gig…' : 'No gig pack loaded'}</h1>
            <p>{isBandMember ? 'Ask your band Leader to set up a setlist.' : 'Import a gig pack or sync from the local Stage Relay to get started.'}</p>
            {!isBandMember && <button onClick={() => setSetupOpen(true)} type="button">Gig Setup / Sync</button>}
          </div>
        ) : (
          <>
            <header className="offline-stage-song-heading">
              <div className="offline-stage-song-title">
                <p>{currentEntry.category.name}</p>
                <h1>{currentSong.title}</h1>
              </div>
              <div className="offline-stage-song-meta">
                <span>KEY <b>{currentKey}</b></span>
                {currentSong.bpm > 0 && <span>{currentSong.bpm} BPM</span>}
                {currentSong.timeSignature && <span>{currentSong.timeSignature}</span>}
              </div>
            </header>
            <div className="offline-stage-reader" ref={scrollContainerRef}>
              <ChordLyrics
                content={currentSong.content || ''}
                fontScale={settings.fontScale}
                preferFlats={preferFlats}
                transpose={currentTranspose}
                viewMode={settings.viewMode}
              />
            </div>
          </>
        )}
      </section>

      <footer className={`offline-stage-controls${displayOpen ? ' is-display-open' : ''}`} ref={controlsRef}>
        <div className="offline-stage-navigation">
          <button aria-label="Previous song" className="offline-stage-prev" disabled={currentIndex <= 0} onClick={() => navigateBy(-1)} type="button">
            <span aria-hidden="true">←</span><span className="offline-stage-nav-long" aria-hidden="true"> Previous Song</span>
          </button>
          {/* Following moves this device with the leader. Tapping it, or
              moving to another song, browses freely until Follow leader. */}
          {showFollowToggle && (
            <button
              aria-label={settings.freeBrowse ? 'Follow leader' : 'Following the leader. Tap to browse on your own'}
              className={settings.freeBrowse ? 'offline-stage-follow is-free' : 'offline-stage-follow'}
              onClick={() => settings.freeBrowse ? returnToLeaderSync() : updateSetting('freeBrowse', true)}
              title={settings.freeBrowse ? 'Go back to the leader\'s song' : 'Browse on your own; the leader keeps going'}
              type="button"
            >
              {settings.freeBrowse ? 'Follow leader' : 'Following'}
            </button>
          )}
          <button aria-label="Next song" className="offline-stage-next" disabled={currentIndex < 0 || currentIndex >= entries.length - 1} onClick={() => navigateBy(1)} type="button">
            <span aria-hidden="true">Next<span className="offline-stage-nav-long"> Song</span> →</span>
          </button>
          <button
            aria-controls="offline-stage-display"
            aria-expanded={displayOpen}
            aria-label="Aa display options: chords, text size, key"
            className="offline-stage-display-toggle"
            onClick={() => setDisplayOpen((open) => !open)}
            ref={displayToggleRef}
            type="button"
          >
            Aa
          </button>
        </div>
        <div className="offline-stage-performer-controls" id="offline-stage-display">
          <button
            aria-pressed={settings.viewMode === 'musician'}
            className={settings.viewMode === 'musician' ? 'offline-stage-chords-toggle is-selected' : 'offline-stage-chords-toggle'}
            onClick={() => updateSetting('viewMode', settings.viewMode === 'musician' ? 'vocalist' : 'musician')}
            type="button"
          >Chords</button>
          <div className="offline-stage-adjust-control" aria-label="Font size">
            <span>Font</span>
            <button aria-label="A− smaller text" onClick={() => updateSetting('fontScale', Math.max(.8, settings.fontScale - .1))} type="button">A−</button>
            <button aria-label="A+ larger text" onClick={() => updateSetting('fontScale', Math.min(1.7, settings.fontScale + .1))} type="button">A+</button>
          </div>
          <div className="offline-stage-adjust-control" aria-label="Local transpose">
            <span>Transpose</span>
            <button aria-label="Transpose −1 semitone" onClick={() => changeTranspose(-1)} type="button">−1</button>
            <b title="Applies to this song in this gig only">{currentTranspose > 0 ? `+${currentTranspose}` : currentTranspose}</b>
            <button aria-label="Transpose +1 semitone" onClick={() => changeTranspose(1)} type="button">+1</button>
          </div>
          {/* Followers scroll with the leader, so only a leader has this. */}
          {settings.role === 'leader' && (
            <label className="offline-stage-scroll-control">
              <span><input checked={settings.autoScroll} onChange={(event) => changeAutoScroll(event.target.checked)} type="checkbox" /> Auto-scroll</span>
              <input
                aria-label="Auto-scroll speed"
                max="3"
                min="0.5"
                onChange={(event) => changeScrollSpeed(Number(event.target.value))}
                step="0.5"
                type="range"
                value={settings.scrollSpeed}
              />
            </label>
          )}
        </div>
      </footer>

      {statusMessage && (
        <div className="offline-stage-toast" role="status">
          <span>{statusMessage}</span>
          <button aria-label="Dismiss message" onClick={() => setStatusMessage('')} type="button">×</button>
        </div>
      )}

      {((setupOpen && !isBandMember) || categoryDrawerOpen) && (
        <button aria-label="Close drawer" className="offline-stage-drawer-backdrop" onClick={() => {
          setSetupOpen(false);
          setCategoryDrawerOpen(false);
        }} type="button" />
      )}
      {setupOpen && !isBandMember && (
        <aside aria-label="Gig Setup and Sync" className="offline-stage-drawer">
          <header><div><h2>Gig Setup / Sync</h2><p>Keep this device ready for offline performance.</p></div><button aria-label="Close setup drawer" onClick={() => setSetupOpen(false)} type="button">×</button></header>
          <label className="offline-stage-theme-control">
            <span>Appearance</span>
            <select aria-label="Stage appearance" onChange={(event) => updateSetting('theme', event.target.value)} value={settings.theme}>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <button className="offline-stage-drawer-primary" disabled={syncing} onClick={() => refreshPack(true).catch(() => {})} type="button">
            {syncing ? 'Syncing…' : 'Sync Gig Now'}
          </button>
          <button className="offline-stage-drawer-button" disabled={!pack} onClick={() => downloadGigPack(pack)} type="button">Export Gig Pack (.json)</button>
          <button className="offline-stage-drawer-button" onClick={() => fileInputRef.current?.click()} type="button">Import Gig Pack (.json)</button>
          <input accept="application/json,.json" className="offline-stage-hidden-input" onChange={(event) => void importGigPack(event.target.files?.[0])} ref={fileInputRef} type="file" />
          <p className="offline-stage-drawer-note">{pack ? `${entries.length} songs cached on this device.` : 'No saved gig pack found on this device.'}</p>
          <small className="offline-stage-connection">{sync.connected ? 'Connected to the Local Stage Relay' : sync.online ? 'Relay unavailable · browsing from this device cache' : 'Offline · browsing from this device cache'}</small>
        </aside>
      )}
      {categoryDrawerOpen && (
        <aside aria-label="Setlist song navigation" className="offline-stage-drawer offline-stage-song-drawer">
          <header><div><h2>{pack?.setlist?.gigName || 'Setlist'}</h2><p>Categories and song order</p></div><button aria-label="Close song drawer" onClick={() => setCategoryDrawerOpen(false)} type="button">×</button></header>
          <input aria-label="Search songs" className="offline-stage-song-search" onChange={(event) => setSongSearch(event.target.value)} placeholder="Search songs or artists" type="search" value={songSearch} />
          {(pack?.setlist?.categories || []).filter((category) => !searchQuery || matchingEntries.some((entry) => entry.category.id === category.id)).map((category) => (
            <section className="offline-stage-drawer-category" key={category.id}>
              <h3>{category.name}</h3>
              {matchingEntries.filter((entry) => entry.category.id === category.id).map((entry) => {
                return (
                  <button
                    className={currentEntry?.key === entry.key ? 'offline-stage-drawer-song is-active' : 'offline-stage-drawer-song'}
                    key={entry.key}
                    onClick={() => navigateToEntry(entry)}
                    type="button"
                  >
                    <span>{entry.song.title}</span><small>{entry.song.defaultKey || '-'}</small>
                  </button>
                );
              })}
            </section>
          ))}
          {entries.length === 0 && <p className="offline-stage-drawer-note">Import or sync a gig pack to see songs.</p>}
          {entries.length > 0 && searchQuery && matchingEntries.length === 0 && <p className="offline-stage-drawer-note" role="status">No songs found.</p>}
        </aside>
      )}
    </main>
  );
}
