import { describe, expect, it } from 'vitest';
import { followerTransposeUpdate, songTransposeOf, withSongTranspose } from './gigTranspose';

describe('per-song transpose for one gig', () => {
  it('defaults every song to its written key', () => {
    expect(songTransposeOf({}, 'song-3')).toBe(0);
    expect(songTransposeOf(undefined, 'song-3')).toBe(0);
  });

  it('changes only the song that was transposed', () => {
    const gig = withSongTranspose({}, 'song-3', 2);
    expect(songTransposeOf(gig, 'song-3')).toBe(2);
    expect(songTransposeOf(gig, 'song-4')).toBe(0);
  });

  it('does not modify the previous map', () => {
    const before = { 'song-1': -1 };
    const after = withSongTranspose(before, 'song-2', 3);
    expect(before).toEqual({ 'song-1': -1 });
    expect(after).toEqual({ 'song-1': -1, 'song-2': 3 });
  });

  it('forgets a song moved back to its written key', () => {
    expect(withSongTranspose({ 'song-3': 2 }, 'song-3', 0)).toEqual({});
  });

  it('clamps to one octave either way', () => {
    expect(songTransposeOf(withSongTranspose({}, 's', 40), 's')).toBe(12);
    expect(songTransposeOf(withSongTranspose({}, 's', -40), 's')).toBe(-12);
  });
});

describe('followerTransposeUpdate', () => {
  it("adopts the leader's key the first time the band reaches a song", () => {
    expect(followerTransposeUpdate(null, { songId: 's3', transpose: 2 }, undefined)).toBe(2);
    expect(followerTransposeUpdate({ songId: 's2', transpose: 0 }, { songId: 's3', transpose: 2 }, undefined)).toBe(2);
  });

  it("keeps a singer's own key when the leader arrives at that song", () => {
    expect(followerTransposeUpdate({ songId: 's2', transpose: 0 }, { songId: 's3', transpose: 2 }, -1)).toBeUndefined();
  });

  it("applies the leader's change to the song they are on, overriding the singer", () => {
    expect(followerTransposeUpdate({ songId: 's3', transpose: 2 }, { songId: 's3', transpose: 3 }, -1)).toBe(3);
  });

  it('ignores repeated states such as scroll updates', () => {
    expect(followerTransposeUpdate({ songId: 's3', transpose: 2 }, { songId: 's3', transpose: 2 }, -1)).toBeUndefined();
  });

  it('ignores states without a usable transpose', () => {
    expect(followerTransposeUpdate(null, { songId: 's3' }, undefined)).toBeUndefined();
    expect(followerTransposeUpdate(null, { songId: '', transpose: 2 }, undefined)).toBeUndefined();
  });

  it('clamps values from the relay', () => {
    expect(followerTransposeUpdate(null, { songId: 's3', transpose: 30 }, undefined)).toBe(12);
  });
});
