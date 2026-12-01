import { describe, expect, it } from 'vitest';
import { createLeaveGuard } from './leaveGuard';

describe('createLeaveGuard', () => {
  it('reports unsaved changes while any source is dirty', () => {
    const guard = createLeaveGuard();
    const lyrics = {};
    const chords = {};
    guard.setDirty(lyrics, true);
    guard.setDirty(chords, true);
    guard.setDirty(lyrics, false);
    expect(guard.hasUnsavedChanges()).toBe(true);
    guard.setDirty(chords, false);
    expect(guard.hasUnsavedChanges()).toBe(false);
  });

  it('warns on leave only when something is dirty and leaving was not chosen', () => {
    const guard = createLeaveGuard();
    expect(guard.shouldWarn()).toBe(false);
    guard.setDirty('editor', true);
    expect(guard.shouldWarn()).toBe(true);
    guard.allowLeave();
    expect(guard.shouldWarn()).toBe(false);
  });

  it('turns the warning back on when the page is shown again', () => {
    const guard = createLeaveGuard();
    guard.setDirty('editor', true);
    guard.allowLeave();
    guard.resetLeave();
    expect(guard.shouldWarn()).toBe(true);
  });

  it('tells a listener when the page goes from clean to dirty and back', () => {
    const changes = [];
    const guard = createLeaveGuard({ onDirtyChange: (dirty) => changes.push(dirty) });
    guard.setDirty('a', true);
    guard.setDirty('b', true);
    guard.setDirty('a', false);
    guard.setDirty('b', false);
    guard.setDirty('b', false);
    expect(changes).toEqual([true, false]);
  });
});
