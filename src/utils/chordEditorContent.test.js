import { describe, expect, it } from 'vitest';
import { parseChordEditorContent, serializeChordEditorContent } from './chordEditorContent';

const roundTrip = (content) => {
  const { lines, attached } = parseChordEditorContent(content);
  return serializeChordEditorContent(lines, attached);
};

describe('parseChordEditorContent', () => {
  it('attaches a chord to the word it starts on', () => {
    const { lines, attached } = parseChordEditorContent('[G]Under the [Em]lights');
    expect(lines[0]).toMatchObject({ type: 'lyrics', words: ['Under', 'the', 'lights'] });
    expect(attached).toEqual({ '0:0': 'G', '0:2': 'Em' });
  });

  it('keeps section markers and blank lines as their own line types', () => {
    const { lines } = parseChordEditorContent('{Verse 1}\n\nhello');
    expect(lines.map((line) => line.type)).toEqual(['section', 'blank', 'lyrics']);
    expect(lines[0].section).toBe('{Verse 1}');
  });

  it('turns a chord followed by a space into a chord box before the word', () => {
    const { lines, attached } = parseChordEditorContent('[G] Under');
    expect(attached).toEqual({});
    expect(lines[0].chordBoxes).toEqual([{ position: 0, chords: ['G'] }]);
  });

  it('moves a chord-only line onto the end of the lyric line above it', () => {
    const { lines } = parseChordEditorContent('Hello world\n[C][G]');
    expect(lines).toHaveLength(1);
    expect(lines[0].chordBoxes).toEqual([
      { position: 2, chords: ['C'] },
      { position: 2, chords: ['G'] },
    ]);
  });
});

describe('serializeChordEditorContent', () => {
  it('round-trips a typical verse and chorus unchanged', () => {
    const content = '{Verse 1}\n[G]Under the [D/F#]harbour [Em]lights\n\n{Chorus}\n[C]Sing it [G]loud';
    expect(roundTrip(content)).toBe(content);
  });

  it('round-trips chord boxes that sit between words', () => {
    expect(roundTrip('[G] Under the [C] lights')).toBe('[G] Under the [C] lights');
  });

  it('writes chords attached in the editor back into ChordPro', () => {
    const { lines } = parseChordEditorContent('Under the lights');
    expect(serializeChordEditorContent(lines, { '0:1': 'Am' })).toBe('Under [Am]the lights');
  });

  it('keeps a trailing chord box at the end of the line', () => {
    expect(roundTrip('Hello world\n[C][G]')).toBe('Hello world [C][G]');
  });

  it('drops empty chord slots instead of writing empty brackets', () => {
    const lines = [{ type: 'chords', section: '', words: [], chords: ['C', '', 'G'] }];
    expect(serializeChordEditorContent(lines, {})).toBe('[C][G]');
  });
});
