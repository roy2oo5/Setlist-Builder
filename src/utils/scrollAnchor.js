// Scroll positions shared over live sync. A position is a lyric line and how
// far into it the reader's top edge sits, not a pixel offset: the leader's
// and followers' screens differ in width and text size, so the same line
// wraps differently on each, but every device lists the same lines.

// Offsets closer than this are the same place on screen.
const SAME_OFFSET = 0.01;

/**
 * @param {{ line: number, offset: number }} a
 * @param {{ line: number, offset: number } | null} b
 * @returns {boolean} whether both name the same place
 */
export function sameScrollAnchor(a, b) {
  return Boolean(b) && a.line === b.line && Math.abs(a.offset - b.offset) < SAME_OFFSET;
}

/**
 * @param {Element} reader the scrolling element
 * @param {Element[]} lines one element per lyric line, in order
 * @returns {{ lineIndex: number, offset: number } | null} offset is 0-1
 */
export function getReaderScrollAnchor(reader, lines) {
  if (!lines.length) return null;
  const readerTop = reader.getBoundingClientRect().top + reader.clientTop;
  let lineIndex = lines.length - 1;
  for (let index = 0; index < lines.length; index += 1) {
    if (lines[index].getBoundingClientRect().bottom > readerTop) {
      lineIndex = index;
      break;
    }
  }
  const lineRect = lines[lineIndex].getBoundingClientRect();
  const offset = lineRect.height > 0
    ? Math.min(1, Math.max(0, (readerTop - lineRect.top) / lineRect.height))
    : 0;
  return { lineIndex, offset };
}

/**
 * Scrolls `reader` so the anchored line sits at its top.
 * @param {Element | null} reader
 * @param {Element[]} lines
 * @param {{ line: number, offset: number }} anchor
 */
export function applyReaderScrollAnchor(reader, lines, anchor) {
  if (!reader || !lines.length) return;
  // The leader is at the start of the song (its heading is still showing):
  // show the very top, padding included, not the first line flush.
  if (anchor.line === 0 && anchor.offset === 0) {
    reader.scrollTop = 0;
    return;
  }
  const line = lines[Math.min(anchor.line, lines.length - 1)];
  if (!line) return;
  const readerTop = reader.getBoundingClientRect().top + reader.clientTop;
  const lineRect = line.getBoundingClientRect();
  const target = reader.scrollTop + lineRect.top - readerTop + lineRect.height * anchor.offset;
  reader.scrollTop = Math.max(0, Math.min(reader.scrollHeight - reader.clientHeight, target));
}
