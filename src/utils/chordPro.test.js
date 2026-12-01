import { describe, expect, it } from 'vitest';
import {
  getDiatonicChords,
  isChordSymbol,
  keyPrefersFlats,
  mergeLyricsEdit,
  parseChordProLine,
  stripChords,
  transposeChord,
  transposeContent,
  transposeKey,
} from './chordPro';

describe('isChordSymbol', () => {
  it.each([
    'C', 'Am', 'F#m7', 'Bbmaj7', 'Dsus4', 'G/B', 'Am7/G', 'C6/9', 'E7#9', 'Cadd9', 'Bdim', 'Caug', 'C(add9)', 'Gm7b5',
    'CMaj7', 'CMAJ7', 'Cma7', 'Cmi7', 'C7alt', 'C9(no3)', 'Cdom7', 'CΔ7', 'C♯m', 'B♭', 'Am(maj7)', 'C7sus4', 'C°7', 'Cø7', 'C-7',
  ])(
    'accepts %s',
    (chord) => expect(isChordSymbol(chord)).toBe(true),
  );
  it.each(['Chorus', 'Bridge', 'Verse 1', 'x2', 'N.C.', 'Guitar Solo', 'Cmon', 'Coda', 'Ending', 'Fade', 'Amen', 'Outro', ''])(
    'rejects %s',
    (text) => expect(isChordSymbol(text)).toBe(false),
  );
});

describe('extended chord spellings', () => {
  it.each([
    ['CMaj7', 2, 'DMaj7'],
    ['Cma7', 2, 'Dma7'],
    ['C7alt', 2, 'D7alt'],
    ['C9(no3)', 2, 'D9(no3)'],
    ['CΔ7', 2, 'DΔ7'],
    ['C♯m', 1, 'Dm'],
    ['B♭', 2, 'C'],
    ['E♭', 1, 'E'],
  ])('transposes %s by %i to %s', (chord, semitones, expected) => {
    expect(transposeChord(chord, semitones)).toBe(expected);
  });
});

describe('transposeChord', () => {
  it('leaves chords exactly as written when not transposing', () => {
    expect(transposeChord('Bb', 0)).toBe('Bb');
    expect(transposeChord('Eb/G', 12)).toBe('Eb/G');
  });

  it('keeps flat spelling for chords written with flats', () => {
    expect(transposeChord('Bb', 2)).toBe('C');
    expect(transposeChord('Eb', 1)).toBe('E');
    expect(transposeChord('Ab', -1)).toBe('G');
    expect(transposeChord('Bb', 1)).toBe('B');
    expect(transposeChord('Db', 2)).toBe('Eb');
  });

  it('uses flats when asked, for flat target keys', () => {
    expect(transposeChord('G', 3, { preferFlats: true })).toBe('Bb');
    expect(transposeChord('D/F#', 3, { preferFlats: true })).toBe('F/A');
    expect(transposeChord('G', 3)).toBe('A#');
  });

  it('handles enharmonic roots correctly', () => {
    expect(transposeChord('Cb', 1)).toBe('C');
    expect(transposeChord('E#', 1)).toBe('F#');
    expect(transposeChord('Fb', 1)).toBe('F');
    expect(transposeChord('B#', 1)).toBe('C#');
  });

  it('wraps any number of semitones', () => {
    expect(transposeChord('C', -130)).toBe('D');
    expect(transposeChord('C', 130)).toBe('A#');
  });

  it('transposes slash chords and keeps suffixes', () => {
    expect(transposeChord('Am7/G', 2)).toBe('Bm7/A');
    expect(transposeChord('Cmaj7', 5)).toBe('Fmaj7');
  });

  it('never rewrites section tags or annotations', () => {
    expect(transposeChord('Chorus', 2)).toBe('Chorus');
    expect(transposeChord('Bridge', 1)).toBe('Bridge');
    expect(transposeChord('N.C.', 3)).toBe('N.C.');
  });
});

describe('transposeContent', () => {
  it('is a no-op at zero', () => {
    const content = '[Bb]Hold [Eb]on [F/A]now';
    expect(transposeContent(content, 0)).toBe(content);
  });

  it('transposes chords but not section tags', () => {
    expect(transposeContent('[Chorus]\n[G]Sing [C]loud', 2)).toBe('[Chorus]\n[A]Sing [D]loud');
  });
});

describe('keys', () => {
  it('knows which keys are written with flats', () => {
    expect(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Dm', 'Gm', 'Cm', 'Fm'].every(keyPrefersFlats)).toBe(true);
    expect(['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Am', 'Em', 'Bm', 'F#m'].some(keyPrefersFlats)).toBe(false);
  });

  it('spells transposed keys the way musicians write them', () => {
    expect(transposeKey('G', 3)).toBe('Bb');
    expect(transposeKey('C', 3)).toBe('Eb');
    expect(transposeKey('Bb', 2)).toBe('C');
    expect(transposeKey('E', 2)).toBe('F#');
    expect(transposeKey('Em', 3)).toBe('Gm');
    expect(transposeKey('Bb', 0)).toBe('Bb');
  });
});

describe('getDiatonicChords', () => {
  it.each([
    ['C', 'C Dm Em F G Am Bdim'],
    ['G', 'G Am Bm C D Em F#dim'],
    ['Bb', 'Bb Cm Dm Eb F Gm Adim'],
    ['Eb', 'Eb Fm Gm Ab Bb Cm Ddim'],
    ['F', 'F Gm Am Bb C Dm Edim'],
    ['Db', 'Db Ebm Fm Gb Ab Bbm Cdim'],
    ['Am', 'Am Bdim C Dm Em F G'],
    ['Gm', 'Gm Adim Bb Cm Dm Eb F'],
    ['F#m', 'F#m G#dim A Bm C#m D E'],
    ['C#m', 'C#m D#dim E F#m G#m A B'],
  ])('builds the chords of %s', (key, expected) => {
    expect(getDiatonicChords(key).join(' ')).toBe(expected);
  });

  it('returns an empty list for an unknown key', () => {
    expect(getDiatonicChords('H')).toEqual([]);
  });
});

describe('parseChordProLine', () => {
  it('keeps an unclosed bracket as lyrics', () => {
    expect(parseChordProLine('[G Hello')).toEqual([{ chord: '', lyric: '[G Hello' }]);
  });
});

describe('mergeLyricsEdit (Edit Lyrics mode)', () => {
  const song = '{Verse 1}\n[G]Amazing [D/F#]grace how [Em]sweet the [C]sound\n[G]That saved a [D]wretch like [G]me';

  it('keeps every chord when a character is added', () => {
    const edited = `${stripChords(song)}!`;
    const merged = mergeLyricsEdit(song, edited);
    expect(merged).toBe(`${song}!`);
    expect(merged.match(/\[[^\]]+\]/g)).toHaveLength(7);
  });

  it('keeps chords attached to their words when fixing a typo mid-line', () => {
    const typo = '[G]Amazng [D]grace';
    const merged = mergeLyricsEdit(typo, 'Amazing grace');
    expect(merged).toBe('[G]Amazing [D]grace');
  });

  it('moves chords with the text when inserting before a chorded word', () => {
    expect(mergeLyricsEdit('[G]grace', 'sweet grace')).toBe('sweet [G]grace');
  });

  it('handles splitting a line with Enter', () => {
    expect(mergeLyricsEdit('[G]One [C]two', '[G]One\n[C]two'.replace(/\[[^\]]+\]/g, ''))).toBe('[G]One\n[C]two');
  });

  it('keeps a chord whose words were deleted at the edit point', () => {
    expect(mergeLyricsEdit('[G]Hello [C]big [D]world', 'Hello world')).toBe('[G]Hello [C][D]world');
  });

  it('treats Windows line endings as unchanged text', () => {
    expect(mergeLyricsEdit('[G]One\r\n[C]Two', 'One\nTwo')).toBe('[G]One\n[C]Two');
  });

  it('drops the chords of lines that were deleted instead of moving them', () => {
    expect(mergeLyricsEdit('[C]Hello [G]world\n[Am]Foo', 'Foo')).toBe('[Am]Foo');
  });

  it('drops old chords when the whole song is replaced by a paste', () => {
    expect(mergeLyricsEdit('[C]Hello [G]world\n[Am]Foo', 'New pasted\nlyrics here')).toBe('New pasted\nlyrics here');
  });

  it('keeps the chord while retyping the only word of a short song', () => {
    const afterBackspaces = mergeLyricsEdit(mergeLyricsEdit('[G]Hi', 'H'), '');
    expect(afterBackspaces).toBe('[G]');
    expect(mergeLyricsEdit(afterBackspaces, 'Yo')).toBe('[G]Yo');
  });

  it('keeps a trailing chord when two lines are joined', () => {
    expect(mergeLyricsEdit('[G]One [C]\nTwo', 'One Two')).toBe('[G]One [C]Two');
  });

  it('never splits an emoji when placing a chord', () => {
    const merged = mergeLyricsEdit('[G]Hi 😀 there', 'Hi 😃 there');
    expect(merged).toBe('[G]Hi 😃 there');
    expect(merged.isWellFormed()).toBe(true);
  });

  it('returns the original when nothing changed', () => {
    expect(mergeLyricsEdit(song, stripChords(song))).toBe(song);
  });
});
