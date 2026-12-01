// Read-only lyric rendering with chords above their words, used by the admin stage page.
import React from 'react';
import { parseChordProLine } from '../utils/chordPro';

export function getChordLineSegments(line) {
  const segments = [];
  let pendingChords = [];
  parseChordProLine(line).forEach((token) => {
    if (token.chord) {
      pendingChords.push(token.chord);
    } else if (token.lyric) {
      segments.push({ chord: pendingChords.join(' '), lyric: token.lyric });
      pendingChords = [];
    }
  });
  if (pendingChords.length) segments.push({ chord: pendingChords.join(' '), lyric: '' });
  if (segments.length === 0) segments.push({ chord: '', lyric: '\u00a0' });
  return segments;
}
export function StageSongLyrics({ content, viewMode }) {
  const lines = (content || '').replace(/\r\n/g, '\n').split('\n');
  return (
    <div className="stage-live-lyrics">
      {lines.map((line, lineIndex) => {
        const section = /^\{([^{}]+)\}$/.exec(line.trim());
        if (section) return <h3 key={lineIndex}>{section[1]}</h3>;
        if (!line.trim()) return <div aria-hidden="true" className="stage-live-line stage-live-line--blank" key={lineIndex} />;
        return (
          <div className="stage-live-line" key={lineIndex}>
            {getChordLineSegments(line).map((segment, segmentIndex) => (
              <span className="stage-live-token" key={segmentIndex}>
                <span className={`stage-live-chord ${viewMode === 'vocalist' ? 'stage-live-chord--hidden' : ''}`}>{segment.chord || '\u00a0'}</span>
                <span className="stage-live-text">{segment.lyric}</span>
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}
