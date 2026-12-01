import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createNoticeStore, INFO_TIMEOUT_MS, MAX_NOTICES, queueNoticeForNextPage, takeQueuedNotice,
} from './noticeStore';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
  };
}

describe('next-page notice queue', () => {
  it('hands a queued notice to the next page exactly once', () => {
    const storage = memoryStorage();
    queueNoticeForNextPage('Signed out here, but not on the server.', { tone: 'info' }, storage);
    expect(takeQueuedNotice(storage)).toEqual({ message: 'Signed out here, but not on the server.', tone: 'info' });
    expect(takeQueuedNotice(storage)).toBeNull();
  });

  it('ignores a corrupted queue entry', () => {
    const storage = memoryStorage();
    storage.setItem('band_notice', '{not json');
    expect(takeQueuedNotice(storage)).toBeNull();
  });

  it('survives storage that throws, such as private browsing', () => {
    const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() {} };
    expect(() => queueNoticeForNextPage('Hello', {}, broken)).not.toThrow();
    expect(takeQueuedNotice(broken)).toBeNull();
  });
});

describe('createNoticeStore', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('adds a notice and tells subscribers', () => {
    const store = createNoticeStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.push('Could not save the song.');
    expect(store.getSnapshot()).toEqual([
      expect.objectContaining({ message: 'Could not save the song.', tone: 'error' }),
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('returns a new array on every change so React sees the update', () => {
    const store = createNoticeStore();
    const before = store.getSnapshot();
    store.push('One');
    expect(store.getSnapshot()).not.toBe(before);
  });

  it('keeps error notices until they are dismissed', () => {
    const store = createNoticeStore();
    const id = store.push('Network failed', { tone: 'error' });
    vi.advanceTimersByTime(INFO_TIMEOUT_MS * 10);
    expect(store.getSnapshot()).toHaveLength(1);
    store.dismiss(id);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('clears info notices on their own', () => {
    const store = createNoticeStore();
    store.push('Signed out', { tone: 'info' });
    vi.advanceTimersByTime(INFO_TIMEOUT_MS - 1);
    expect(store.getSnapshot()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('does not stack the same message twice', () => {
    const store = createNoticeStore();
    const first = store.push('Could not save the song.');
    const second = store.push('Could not save the song.');
    expect(second).toBe(first);
    expect(store.getSnapshot()).toHaveLength(1);
  });

  it('restarts the timer when a repeated info notice arrives', () => {
    const store = createNoticeStore();
    store.push('Saved', { tone: 'info' });
    vi.advanceTimersByTime(INFO_TIMEOUT_MS - 100);
    store.push('Saved', { tone: 'info' });
    vi.advanceTimersByTime(INFO_TIMEOUT_MS - 100);
    expect(store.getSnapshot()).toHaveLength(1);
    vi.advanceTimersByTime(100);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it(`shows at most ${MAX_NOTICES} notices, dropping the oldest`, () => {
    const store = createNoticeStore();
    for (let index = 1; index <= MAX_NOTICES + 2; index += 1) store.push(`Problem ${index}`);
    const messages = store.getSnapshot().map((notice) => notice.message);
    expect(messages).toHaveLength(MAX_NOTICES);
    expect(messages[messages.length - 1]).toBe(`Problem ${MAX_NOTICES + 2}`);
    expect(messages).not.toContain('Problem 1');
  });

  it('drops an info notice before an error nobody has dismissed', () => {
    const store = createNoticeStore();
    store.push('First error');
    store.push('Saved', { tone: 'info' });
    for (let index = 2; index <= MAX_NOTICES; index += 1) store.push(`Error ${index}`);
    const messages = store.getSnapshot().map((notice) => notice.message);
    expect(messages).toContain('First error');
    expect(messages).not.toContain('Saved');
    expect(messages).toHaveLength(MAX_NOTICES);
  });

  it('keeps a sticky notice until it is dismissed and carries its action', () => {
    const store = createNoticeStore();
    const onAction = vi.fn();
    const id = store.push('Deleted "Saltwater".', { tone: 'info', sticky: true, action: { label: 'Undo', onAction } });
    vi.advanceTimersByTime(INFO_TIMEOUT_MS * 5);
    const [notice] = store.getSnapshot();
    expect(notice.action.label).toBe('Undo');
    notice.action.onAction();
    expect(onAction).toHaveBeenCalled();
    store.dismiss(id);
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('gives every action notice its own card, even with the same text', () => {
    const store = createNoticeStore();
    const first = store.push('Deleted "Intro".', { tone: 'info', sticky: true, action: { label: 'Undo', onAction: vi.fn() } });
    const second = store.push('Deleted "Intro".', { tone: 'info', sticky: true, action: { label: 'Undo', onAction: vi.fn() } });
    expect(second).not.toBe(first);
    expect(store.getSnapshot()).toHaveLength(2);
  });

  it('tells an action notice when it is pushed off the stack', () => {
    const store = createNoticeStore();
    const onEvict = vi.fn();
    store.push('Deleted "One".', { tone: 'info', sticky: true, action: { label: 'Undo', onAction: vi.fn(), onEvict } });
    for (let index = 1; index <= MAX_NOTICES; index += 1) store.push(`Problem ${index}`);
    expect(onEvict).toHaveBeenCalledTimes(1);
  });

  it('ignores empty messages', () => {
    const store = createNoticeStore();
    expect(store.push('   ')).toBeNull();
    expect(store.getSnapshot()).toHaveLength(0);
  });

  it('stops notifying a listener after it unsubscribes', () => {
    const store = createNoticeStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    unsubscribe();
    store.push('Hello');
    expect(listener).not.toHaveBeenCalled();
  });
});
