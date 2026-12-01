import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createUndoableActions, UNDO_WINDOW_MS } from './undoableActions';

const flushPromises = () => new Promise((resolve) => { setImmediate(resolve); });

describe('createUndoableActions', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }));
  afterEach(() => vi.useRealTimers());

  it('runs the action once the undo window ends', async () => {
    const actions = createUndoableActions();
    const run = vi.fn().mockResolvedValue();
    actions.schedule('song-1', run);
    vi.advanceTimersByTime(UNDO_WINDOW_MS - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('hides the item while pending and after it is done', async () => {
    const actions = createUndoableActions();
    actions.schedule('song-1', vi.fn().mockResolvedValue());
    expect(actions.isHidden('song-1')).toBe(true);
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    await flushPromises();
    expect(actions.isHidden('song-1')).toBe(true);
  });

  it('never runs an undone action and shows the item again', () => {
    const actions = createUndoableActions();
    const run = vi.fn();
    actions.schedule('song-1', run);
    expect(actions.undo('song-1')).toBe(true);
    vi.advanceTimersByTime(UNDO_WINDOW_MS * 2);
    expect(run).not.toHaveBeenCalled();
    expect(actions.isHidden('song-1')).toBe(false);
  });

  it('pauses the countdown while the person is reading the notice', () => {
    const actions = createUndoableActions();
    const run = vi.fn().mockResolvedValue();
    actions.schedule('song-1', run);
    vi.advanceTimersByTime(4000);
    actions.pause('song-1');
    vi.advanceTimersByTime(UNDO_WINDOW_MS * 3);
    expect(run).not.toHaveBeenCalled();
    actions.resume('song-1');
    vi.advanceTimersByTime(UNDO_WINDOW_MS - 4000 - 1);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('sends everything at once with keepalive when the page is closing', async () => {
    const actions = createUndoableActions();
    const first = vi.fn().mockResolvedValue();
    const second = vi.fn().mockResolvedValue();
    actions.schedule('a', first);
    actions.schedule('b', second);
    await actions.flushAll({ keepalive: true });
    expect(first).toHaveBeenCalledWith({ keepalive: true });
    expect(second).toHaveBeenCalledWith({ keepalive: true });
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('brings the item back and reports the error when the action fails', async () => {
    const actions = createUndoableActions();
    const onFailed = vi.fn();
    const onCommitted = vi.fn();
    actions.schedule('song-1', vi.fn().mockRejectedValue(new Error('Server said no.')), { onFailed, onCommitted });
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    await flushPromises();
    expect(onFailed).toHaveBeenCalledWith(expect.objectContaining({ message: 'Server said no.' }));
    expect(onCommitted).not.toHaveBeenCalled();
    expect(actions.isHidden('song-1')).toBe(false);
  });

  it('reports success once the action completes', async () => {
    const actions = createUndoableActions();
    const onCommitted = vi.fn();
    actions.schedule('song-1', vi.fn().mockResolvedValue(), { onCommitted });
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    await flushPromises();
    expect(onCommitted).toHaveBeenCalledTimes(1);
  });

  it('ignores a second request for the same item', () => {
    const actions = createUndoableActions();
    const run = vi.fn().mockResolvedValue();
    expect(actions.schedule('song-1', run)).toBe(true);
    expect(actions.schedule('song-1', run)).toBe(false);
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('tells the caller the moment the request starts, and refuses undo from then on', async () => {
    const actions = createUndoableActions();
    let finish;
    const onSending = vi.fn();
    actions.schedule('song-1', () => new Promise((resolve) => { finish = resolve; }), { onSending });
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    expect(onSending).toHaveBeenCalledTimes(1);
    expect(actions.undo('song-1')).toBe(false);
    finish();
    await flushPromises();
    expect(actions.isHidden('song-1')).toBe(true);
  });

  it('can send one action straight away', async () => {
    const actions = createUndoableActions();
    const run = vi.fn().mockResolvedValue();
    actions.schedule('song-1', run);
    await actions.commitNow('song-1');
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(UNDO_WINDOW_MS);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('tells subscribers when the hidden set changes', () => {
    const actions = createUndoableActions();
    const listener = vi.fn();
    actions.subscribe(listener);
    actions.schedule('song-1', vi.fn());
    actions.undo('song-1');
    expect(listener).toHaveBeenCalledTimes(2);
    expect(actions.getSnapshot()).not.toContain('song-1');
  });
});
