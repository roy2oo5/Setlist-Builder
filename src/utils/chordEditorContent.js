/**
 * Converts between ChordPro text and the chord editor's line model.
 *
 * A line is one of:
 *   { type: 'blank' }
 *   { type: 'section', section: '{Verse 1}' }
 *   { type: 'chords', chords: ['C', 'G'] }               chord-only line
 *   { type: 'lyrics', words: [...], chordBoxes: [...] }   lyric line
 * `attached` maps "lineIndex:wordIndex" to the chord that starts on that word.
 * A chord box is a chord that sits between words: { position, chords: [chord] }.
 */

/**
 * @param {string} content ChordPro source
 * @returns {{ lines: object[], attached: Record<string, string> }}
 */
export function parseChordEditorContent(content) {
  const attached = {};
  const parsedLines = content.split(/\r?\n/).map((line, lineIndex) => {
    if (!line.trim()) return { type: 'blank', section: '', words: [] };
    if (/^\s*\{[^{}]+\}\s*$/.test(line)) {
      return { type: 'section', section: line.trim(), words: [] };
    }

    let plainText = '';
    let cursor = 0;
    const chordMarkers = [];
    const chordPattern = /\[([^\]]+)\]/g;
    let match;
    while ((match = chordPattern.exec(line)) !== null) {
      plainText += line.slice(cursor, match.index);
      chordMarkers.push({ chord: match[1], position: plainText.length });
      cursor = chordPattern.lastIndex;
    }
    plainText += line.slice(cursor);

    const wordMatches = [...plainText.matchAll(/\S+/g)];
    if (wordMatches.length === 0 && chordMarkers.length > 0) {
      return { type: 'chords', section: '', words: [], chords: chordMarkers.map(({ chord }) => chord) };
    }

    const chordGroups = chordMarkers.reduce((groups, marker) => {
      const previousGroup = groups[groups.length - 1];
      if (previousGroup?.position === marker.position) previousGroup.chords.push(marker.chord);
      else groups.push({ position: marker.position, chords: [marker.chord] });
      return groups;
    }, []);
    const chordBoxes = [];
    chordGroups.forEach(({ position, chords }) => {
      const containingWordIndex = wordMatches.findIndex((word) => (
        position >= word.index && position < word.index + word[0].length
      ));
      const nextWordIndex = wordMatches.findIndex((word) => word.index >= position);
      const wordIndex = containingWordIndex >= 0 ? containingWordIndex : nextWordIndex;
      const isBox = containingWordIndex < 0 && (
        wordIndex < 0 || plainText.slice(position, wordMatches[wordIndex].index).length > 0
      );
      if (isBox) {
        chords.forEach((chord) => {
          chordBoxes.push({ position: wordIndex < 0 ? wordMatches.length : wordIndex, chords: [chord] });
        });
      } else if (wordIndex >= 0) {
        attached[`${lineIndex}:${wordIndex}`] = chords[chords.length - 1];
      }
    });

    return { type: 'lyrics', section: '', words: wordMatches.map((word) => word[0]), chordBoxes };
  });

  parsedLines.forEach((line, lineIndex) => {
    if (line.type !== 'chords') return;
    let targetLineIndex = -1;
    for (let index = lineIndex - 1; index >= 0; index -= 1) {
      if (parsedLines[index].type === 'section') break;
      if (parsedLines[index].type === 'lyrics') {
        targetLineIndex = index;
        break;
      }
    }
    if (targetLineIndex < 0) {
      for (let index = lineIndex + 1; index < parsedLines.length; index += 1) {
        if (parsedLines[index].type === 'section') break;
        if (parsedLines[index].type === 'lyrics') {
          targetLineIndex = index;
          break;
        }
      }
    }
    if (targetLineIndex < 0) return;
    const targetLine = parsedLines[targetLineIndex];
    const position = targetLineIndex < lineIndex ? targetLine.words.length : 0;
    targetLine.chordBoxes.push(...line.chords.map((chord) => ({ position, chords: [chord] })));
    line.type = 'migrated-chords';
  });

  const lineIndexMap = new Map();
  const lines = parsedLines.filter((line, originalIndex) => {
    if (line.type === 'migrated-chords') return false;
    lineIndexMap.set(originalIndex, lineIndexMap.size);
    return true;
  });
  const remappedAttached = Object.entries(attached).reduce((next, [tokenId, chord]) => {
    const [originalLineIndex, wordIndex] = tokenId.split(':').map(Number);
    const lineIndex = lineIndexMap.get(originalLineIndex);
    if (lineIndex !== undefined) next[`${lineIndex}:${wordIndex}`] = chord;
    return next;
  }, {});
  return { lines, attached: remappedAttached };
}

/**
 * Writes the editor's lines back to ChordPro. Inverse of parseChordEditorContent.
 * @param {object[]} lines
 * @param {Record<string, string>} attached
 * @returns {string}
 */
export function serializeChordEditorContent(lines, attached) {
  return lines.map((line, lineIndex) => {
    if (line.type === 'blank') return '';
    if (line.type === 'section') return line.section;
    if (line.type === 'chords') return line.chords.filter(Boolean).map((chord) => `[${chord}]`).join('');
    return Array.from({ length: line.words.length + 1 }, (_, wordIndex) => {
      const chordBoxContent = (line.chordBoxes || [])
        .filter((box) => box.position === wordIndex)
        .flatMap((box) => box.chords)
        .filter(Boolean)
        .map((chord) => `[${chord}]`)
        .join('');
      const hasWord = wordIndex < line.words.length;
      const tokenId = `${lineIndex}:${wordIndex}`;
      return `${wordIndex > 0 && (chordBoxContent || hasWord) ? ' ' : ''}` +
        `${chordBoxContent}${chordBoxContent && hasWord ? ' ' : ''}` +
        `${hasWord ? `${attached[tokenId] ? `[${attached[tokenId]}]` : ''}${line.words[wordIndex]}` : ''}`;
    }).join('');
  }).join('\n');
}
