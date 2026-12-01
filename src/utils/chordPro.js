const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const NATURAL_INDEX = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// Keys conventionally written with flats or sharps; used to spell transposed
// chords the way musicians expect (Bb, not A#, in the key of F).
const FLAT_KEYS = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm', 'Abm']);
const SHARP_KEYS = new Set(['G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m']);

const MAJOR_SCALE = { steps: [0, 2, 4, 5, 7, 9, 11], qualities: ['', 'm', 'm', '', '', 'm', 'dim'] };
const MINOR_SCALE = { steps: [0, 2, 3, 5, 7, 8, 10], qualities: ['m', 'dim', '', 'm', 'm', '', ''] };

const NOTE = '([A-G])([#b♯♭]?)';
// Every token a chord name can be built from. Words like "Chorus", "Coda" or
// "Bridge" do not match, so section tags are never transposed.
const CHORD_SUFFIX = '((?:maj|Maj|MAJ|min|mi|ma|m|M|dim|dom|aug|sus|add|alt|omit|no|Δ|\\+|-|°|ø|\\d|\\(|\\)|#|b|♯|♭|,|/(?=\\d))*)';
const CHORD_PATTERN = new RegExp(`^${NOTE}${CHORD_SUFFIX}(?:/${NOTE})?$`);
const BRACKET_PATTERN = /\[([^\]]+)\]/g;

function isSharp(accidental) {
  return accidental === '#' || accidental === '♯';
}

function isFlat(accidental) {
  return accidental === 'b' || accidental === '♭';
}

function noteIndex(letter, accidental) {
  const offset = isSharp(accidental) ? 1 : isFlat(accidental) ? -1 : 0;
  return (NATURAL_INDEX[letter] + offset + 12) % 12;
}

function wrapSemitones(semitones) {
  return ((Math.trunc(semitones) % 12) + 12) % 12;
}

function noteName(index, preferFlats) {
  return (preferFlats ? FLAT_NAMES : SHARP_NAMES)[index];
}

/** True when text is a chord symbol such as "F#m7/C#", not a tag like "Chorus". */
export function isChordSymbol(text) {
  return CHORD_PATTERN.test(text || '');
}

/** True for keys normally written with flats, e.g. "F", "Bb" or "Gm". */
export function keyPrefersFlats(key) {
  return FLAT_KEYS.has((key || '').trim());
}

/**
 * Transposes one chord symbol. Text that is not a chord (section tags,
 * "N.C.", "x2") is returned untouched, and a shift of 0 or a whole number of
 * octaves keeps the chord exactly as written.
 * @param {string} chord
 * @param {number} semitones
 * @param {{ preferFlats?: boolean }} [options] flats or sharps for the result;
 *   defaults to the accidental the chord was written with.
 * @returns {string}
 */
export function transposeChord(chord, semitones, options = {}) {
  const match = CHORD_PATTERN.exec(chord || '');
  const shift = wrapSemitones(semitones || 0);
  if (!match || shift === 0) return chord;
  const [, rootLetter, rootAccidental, suffix, bassLetter, bassAccidental] = match;
  const preferFlats = options.preferFlats ?? isFlat(rootAccidental);
  const root = noteName((noteIndex(rootLetter, rootAccidental) + shift) % 12, preferFlats);
  if (!bassLetter) return root + suffix;
  const bass = noteName((noteIndex(bassLetter, bassAccidental) + shift) % 12, preferFlats);
  return `${root}${suffix}/${bass}`;
}

/** Transposes every [chord] in ChordPro text; annotations are left alone. */
export function transposeContent(content, semitones, options = {}) {
  if (!content || wrapSemitones(semitones || 0) === 0) return content;
  return content.replace(BRACKET_PATTERN, (_, chord) => `[${transposeChord(chord, semitones, options)}]`);
}

/** Transposes a key name and spells it the way the new key is normally written. */
export function transposeKey(key, semitones) {
  const match = /^([A-G])([#b]?)(m?)$/.exec((key || '').trim());
  const shift = wrapSemitones(semitones || 0);
  if (!match || shift === 0) return key;
  const [, letter, accidental, minor] = match;
  const index = (noteIndex(letter, accidental) + shift) % 12;
  const sharpKey = SHARP_NAMES[index] + minor;
  const flatKey = FLAT_NAMES[index] + minor;
  if (sharpKey === flatKey) return sharpKey;
  if (accidental === 'b' && FLAT_KEYS.has(flatKey)) return flatKey;
  if (SHARP_KEYS.has(sharpKey)) return sharpKey;
  return FLAT_KEYS.has(flatKey) ? flatKey : sharpKey;
}

/** The seven diatonic triads of a major or natural minor key. */
export function getDiatonicChords(key) {
  const match = /^([A-G])([#b]?)(m?)$/.exec((key || '').trim());
  if (!match) return [];
  const [, letter, accidental, minor] = match;
  const scale = minor ? MINOR_SCALE : MAJOR_SCALE;
  const tonic = noteIndex(letter, accidental);
  const preferFlats = keyPrefersFlats(key) || (accidental === 'b' && !SHARP_KEYS.has(key));
  return scale.steps.map((step, degree) =>
    noteName((tonic + step) % 12, preferFlats) + scale.qualities[degree]);
}

export function parseChordProLine(line) {
  const tokens = [];
  const pattern = /\[([^\]]+)\]/g;
  let cursor = 0;
  let match;
  while ((match = pattern.exec(line)) !== null) {
    tokens.push({ chord: '', lyric: line.slice(cursor, match.index) });
    tokens.push({ chord: match[1], lyric: '' });
    cursor = match.index + match[0].length;
  }
  tokens.push({ chord: '', lyric: line.slice(cursor) });
  return tokens;
}

/** Removes every [bracket] token, leaving the plain lyrics. */
export function stripChords(content) {
  return (content || '').replace(BRACKET_PATTERN, '');
}

function extractChords(content) {
  const chords = [];
  let text = '';
  let cursor = 0;
  for (const match of content.matchAll(BRACKET_PATTERN)) {
    text += content.slice(cursor, match.index);
    chords.push({ offset: text.length, token: match[0] });
    cursor = match.index + match[0].length;
  }
  return { text: text + content.slice(cursor), chords };
}

function insertChords(text, chords) {
  let output = '';
  let cursor = 0;
  for (const { offset, token } of chords) {
    const position = Math.min(Math.max(offset, cursor), text.length);
    output += text.slice(cursor, position) + token;
    cursor = position;
  }
  return output + text.slice(cursor);
}

function isHighSurrogate(text, index) {
  const code = text.charCodeAt(index);
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(text, index) {
  const code = text.charCodeAt(index);
  return code >= 0xdc00 && code <= 0xdfff;
}

/**
 * Applies an edit made to the chord-free lyrics back onto the ChordPro text,
 * keeping every chord attached to the words it was on.
 *
 * Chords on text deleted within one line stay at the edit point (the user is
 * usually retyping a word). Chords on deleted lines, or on text replaced
 * wholesale by a paste, are dropped with the lyrics they belonged to.
 * @param {string} previousContent ChordPro text before the edit
 * @param {string} editedLyrics the plain lyrics after the edit
 * @returns {string} ChordPro text with the edit applied
 */
export function mergeLyricsEdit(previousContent, editedLyrics) {
  const normalized = (previousContent || '').replace(/\r\n/g, '\n');
  const edited = (editedLyrics || '').replace(/\r\n/g, '\n');
  const { text: oldText, chords } = extractChords(normalized);
  if (oldText === edited) return normalized;

  let prefix = 0;
  const maxPrefix = Math.min(oldText.length, edited.length);
  while (prefix < maxPrefix && oldText[prefix] === edited[prefix]) prefix += 1;
  // Never stop between the two halves of an emoji or other astral character.
  if (prefix > 0 && isHighSurrogate(oldText, prefix - 1)) prefix -= 1;
  let suffix = 0;
  const maxSuffix = maxPrefix - prefix;
  while (suffix < maxSuffix &&
    oldText[oldText.length - 1 - suffix] === edited[edited.length - 1 - suffix]) suffix += 1;
  if (suffix > 0 && isLowSurrogate(oldText, oldText.length - suffix)) suffix -= 1;

  const oldEditEnd = oldText.length - suffix;
  const delta = edited.length - oldText.length;
  const removed = oldText.slice(prefix, oldEditEnd);
  const removedWholeLines = removed.includes('\n') && removed.replace(/\n/g, '').length > 0;
  // A paste over most of the song is a new song, but backspacing the last
  // characters of a tiny one is still a typo fix.
  const replacedMostOfSong = removed.length >= 20 && removed.length > oldText.length / 2;
  const dropRemovedChords = removedWholeLines || replacedMostOfSong;

  const moved = chords.flatMap(({ offset, token }) => {
    if (offset < prefix) return [{ offset, token }];
    // Typing exactly where a chord sits: it stays with the word after it, or,
    // at the end of a line, with the words being typed.
    const typedAtLineEnd = offset === prefix && prefix === oldEditEnd &&
      (offset === oldText.length || oldText[offset] === '\n');
    if (typedAtLineEnd) return [{ offset: prefix, token }];
    if (offset >= oldEditEnd) return [{ offset: offset + delta, token }];
    return dropRemovedChords ? [] : [{ offset: prefix, token }];
  });
  return insertChords(edited, moved);
}
