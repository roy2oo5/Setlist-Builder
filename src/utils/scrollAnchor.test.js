import { describe, expect, it } from 'vitest';
import { applyReaderScrollAnchor, getReaderScrollAnchor, sameScrollAnchor } from './scrollAnchor';

describe('comparing scroll positions', () => {
  it('treats sub-percent differences in the same line as the same place', () => {
    expect(sameScrollAnchor({ line: 4, offset: 0.501 }, { line: 4, offset: 0.505 })).toBe(true);
  });

  it('tells different lines or clearly different offsets apart', () => {
    expect(sameScrollAnchor({ line: 4, offset: 0.5 }, { line: 5, offset: 0.5 })).toBe(false);
    expect(sameScrollAnchor({ line: 4, offset: 0.2 }, { line: 4, offset: 0.5 })).toBe(false);
  });

  it('is never the same as no position', () => {
    expect(sameScrollAnchor({ line: 0, offset: 0 }, null)).toBe(false);
  });
});

// Lyric lines 20px tall, stacked from `firstTop` in viewport coordinates.
function fakeLines(count, firstTop) {
  return Array.from({ length: count }, (_, index) => ({
    getBoundingClientRect: () => ({ top: firstTop + index * 20, bottom: firstTop + (index + 1) * 20, height: 20 }),
  }));
}

function fakeReader(top, { scrollTop = 0, scrollHeight = 1000, clientHeight = 300 } = {}) {
  return { clientTop: 0, scrollTop, scrollHeight, clientHeight, getBoundingClientRect: () => ({ top }) };
}

describe('reader scroll anchor', () => {
  it('names the line at the top of the reader and how far into it', () => {
    // Reader top at 100; line 3 spans 95-115, so a quarter of it is hidden.
    const anchor = getReaderScrollAnchor(fakeReader(100), fakeLines(10, 35));
    expect(anchor).toEqual({ lineIndex: 3, offset: 0.25 });
  });

  it('is the first line with no offset while the song heading is still showing', () => {
    expect(getReaderScrollAnchor(fakeReader(100), fakeLines(10, 180))).toEqual({ lineIndex: 0, offset: 0 });
  });

  it('is the last line once every line has scrolled past', () => {
    expect(getReaderScrollAnchor(fakeReader(500), fakeLines(4, 0))).toEqual({ lineIndex: 3, offset: 1 });
  });

  it('has no anchor for a song without lines', () => {
    expect(getReaderScrollAnchor(fakeReader(100), [])).toBeNull();
  });

  it('scrolls a follower so the leader\'s line sits at its top', () => {
    const reader = fakeReader(100, { scrollTop: 50 });
    // Line 4 is at 100 + 4*20 = 180 on screen; half of it should be hidden.
    applyReaderScrollAnchor(reader, fakeLines(10, 100), { line: 4, offset: 0.5 });
    expect(reader.scrollTop).toBe(50 + 80 + 10);
  });

  it('shows the very top of the song when the leader is at its start', () => {
    // The first line sits below the reader's padding and the first section
    // label's margin; "line 0, no offset" should not scroll those away.
    const reader = fakeReader(100, { scrollTop: 400 });
    applyReaderScrollAnchor(reader, fakeLines(10, -270), { line: 0, offset: 0 });
    expect(reader.scrollTop).toBe(0);
  });

  it('never scrolls past the end of the song', () => {
    const reader = fakeReader(0, { scrollTop: 0, scrollHeight: 400, clientHeight: 300 });
    applyReaderScrollAnchor(reader, fakeLines(30, 0), { line: 29, offset: 0 });
    expect(reader.scrollTop).toBe(100);
  });
});
