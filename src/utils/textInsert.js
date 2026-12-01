/**
 * Inserts text into a string at a textarea-style selection and returns the
 * new value with the cursor placed right after the insertion.
 *
 * With `ownLine`, the insertion gets its own line: a newline is added before
 * it when the cursor is mid-line and after it when text follows on the line.
 *
 * @param {string} value
 * @param {number} selectionStart
 * @param {number} selectionEnd
 * @param {string} insertion
 * @param {{ ownLine?: boolean }} [options]
 * @returns {{ value: string, cursor: number }}
 */
export function insertAtSelection(value, selectionStart, selectionEnd, insertion, { ownLine = false } = {}) {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  const before = value.slice(0, start);
  const after = value.slice(end);
  let text = insertion;
  if (ownLine) {
    if (before && !before.endsWith('\n')) text = `\n${text}`;
    if (!after.startsWith('\n')) text = `${text}\n`;
  }
  return { value: before + text + after, cursor: start + text.length };
}
