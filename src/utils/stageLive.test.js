import { describe, expect, it } from 'vitest';
import {
  gigPackURL,
  liveSyncURL,
  messagesToSend,
  packRefreshFor,
  PENDING_MAX_AGE_MS,
  queueLiveMessage,
  RETRY_CONTENT_REFRESH,
  shouldReannounce,
  shouldReconnect,
} from './stageLive';

describe('live sync addresses', () => {
  it('uses the secure WebSocket scheme on the hosted app', () => {
    expect(liveSyncURL('https://bandbook.co')).toBe('wss://bandbook.co/api/stage/live');
  });

  it('uses plain ws on the hotspot relay', () => {
    expect(liveSyncURL('http://192.168.43.1:8080')).toBe('ws://192.168.43.1:8080/api/stage/live');
  });

  it('asks for the setlist the leader is on, or the newest without one', () => {
    expect(gigPackURL('https://bandbook.co', '')).toBe('https://bandbook.co/api/stage/gig-pack');
    expect(gigPackURL('https://bandbook.co', '65f0c0ffee')).toBe('https://bandbook.co/api/stage/gig-pack?setlistId=65f0c0ffee');
  });

  it('encodes the setlist id', () => {
    expect(gigPackURL('http://x', 'a b&c')).toBe('http://x/api/stage/gig-pack?setlistId=a%20b%26c');
  });
});

describe('reconnecting', () => {
  it('stops when the server refused the sign-in or the band', () => {
    expect(shouldReconnect(4401)).toBe(false);
    expect(shouldReconnect(4403)).toBe(false);
  });

  it('stops on a screen the same account replaced with a newer one', () => {
    expect(shouldReconnect(4409)).toBe(false);
  });

  it('reconnects after a role change, so the new role applies', () => {
    expect(shouldReconnect(1012)).toBe(true);
  });

  it('keeps trying after network drops, restarts and a full hub', () => {
    for (const code of [1000, 1001, 1006, 1011, 1013]) expect(shouldReconnect(code)).toBe(true);
  });
});

describe('when a device downloads the gig again', () => {
  const device = { packSetlistId: 'gig-a', seenContentVersion: 100 };

  it('switches to the setlist the leader opened', () => {
    expect(packRefreshFor(device, { setlistId: 'gig-b', contentVersion: 100 }))
      .toEqual({ setlistId: 'gig-b', switchSetlist: true });
  });

  it('downloads the same setlist again after an Admin saved a change', () => {
    expect(packRefreshFor(device, { setlistId: 'gig-a', contentVersion: 200 }))
      .toEqual({ setlistId: 'gig-a', switchSetlist: false });
  });

  it('notices a change made while the server restarted (version reset)', () => {
    expect(packRefreshFor(device, { setlistId: 'gig-a' }))
      .toEqual({ setlistId: 'gig-a', switchSetlist: false });
  });

  it('keeps its own setlist when no leader has chosen one yet', () => {
    expect(packRefreshFor(device, { setlistId: '', contentVersion: 300 }))
      .toEqual({ setlistId: 'gig-a', switchSetlist: false });
  });

  it('does nothing for song changes and scrolling', () => {
    expect(packRefreshFor(device, { setlistId: 'gig-a', contentVersion: 100 })).toBeNull();
  });

  it('checks once on the first update if anything was saved since the server started', () => {
    // A save can land between the page's own download and the first update.
    expect(packRefreshFor({ packSetlistId: 'gig-a', seenContentVersion: undefined }, { setlistId: 'gig-a', contentVersion: 500 }))
      .toEqual({ setlistId: 'gig-a', switchSetlist: false });
    expect(packRefreshFor({ packSetlistId: 'gig-a', seenContentVersion: undefined }, { setlistId: 'gig-a' }))
      .toBeNull();
  });

  it('tries again on the next update after a failed download', () => {
    expect(packRefreshFor({ packSetlistId: 'gig-a', seenContentVersion: RETRY_CONTENT_REFRESH }, { setlistId: 'gig-a', contentVersion: 100 }))
      .toEqual({ setlistId: 'gig-a', switchSetlist: false });
  });
});

describe('messages waiting for the connection', () => {
  const song = (songId) => ({ type: 'CHANGE_SONG', setlistId: 'gig', songId });
  const scroll = (scrollLine) => ({ type: 'SCROLL_POSITION', scrollLine, scrollOffset: 0 });

  it('keeps the newest of each kind, in the order they last happened', () => {
    let pending = queueLiveMessage({}, scroll(3), 1000);
    pending = queueLiveMessage(pending, { type: 'TRANSPOSE', transpose: 2 }, 1001);
    pending = queueLiveMessage(pending, scroll(9), 1002);
    expect(messagesToSend(pending, 1003)).toEqual([{ type: 'TRANSPOSE', transpose: 2 }, scroll(9)]);
  });

  it('drops a waiting scroll when the song changes: it belonged to the old song', () => {
    let pending = queueLiveMessage({}, scroll(12), 1000);
    pending = queueLiveMessage(pending, song('next'), 1001);
    expect(messagesToSend(pending, 1002)).toEqual([song('next')]);
  });

  it('sends the new song before a scroll within it', () => {
    let pending = queueLiveMessage({}, song('next'), 1000);
    pending = queueLiveMessage(pending, scroll(4), 1001);
    expect(messagesToSend(pending, 1002)).toEqual([song('next'), scroll(4)]);
  });

  it('forgets messages too old to still be what the leader means', () => {
    const pending = queueLiveMessage({}, song('old'), 1000);
    expect(messagesToSend(pending, 1000 + PENDING_MAX_AGE_MS + 1)).toEqual([]);
  });

  it('does not change the queue it was given', () => {
    const before = queueLiveMessage({}, scroll(1), 1000);
    const snapshot = JSON.stringify(before);
    queueLiveMessage(before, song('next'), 1001);
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

describe('when the stage player reconnects', () => {
  const mine = { setlistId: 'gig-a', songId: 'song-3' };

  it('restores the band after a server restart (nobody is leading)', () => {
    expect(shouldReannounce({ setlistId: '', songId: '' }, mine)).toBe(true);
  });

  it('restores its own song and scroll when the band is still there', () => {
    expect(shouldReannounce({ setlistId: 'gig-a', songId: 'song-3' }, mine)).toBe(true);
  });

  it('stays quiet when someone else has moved the band since', () => {
    expect(shouldReannounce({ setlistId: 'gig-a', songId: 'song-10' }, mine)).toBe(false);
    expect(shouldReannounce({ setlistId: 'gig-b', songId: 'song-3' }, mine)).toBe(false);
  });

  it('has nothing to say before it has led', () => {
    expect(shouldReannounce({ setlistId: '', songId: '' }, null)).toBe(false);
  });
});
