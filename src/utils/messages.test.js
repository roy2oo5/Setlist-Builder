import { describe, expect, it } from 'vitest';
import { countLabel, toSentence } from './messages';

describe('countLabel', () => {
  it('uses the singular for exactly one', () => {
    expect(countLabel(1, 'category', 'categories')).toBe('1 category');
  });

  it('uses the plural for zero and more than one', () => {
    expect(countLabel(0, 'song', 'songs')).toBe('0 songs');
    expect(countLabel(88, 'song', 'songs')).toBe('88 songs');
  });

  it('counts a missing value as zero', () => {
    expect(countLabel(undefined, 'song', 'songs')).toBe('0 songs');
  });
});

describe('toSentence', () => {
  it('capitalizes a lowercase server message and ends it with a period', () => {
    expect(toSentence('too many attempts, try again in 30 seconds')).toBe('Too many attempts, try again in 30 seconds.');
  });

  it('leaves a finished sentence alone', () => {
    expect(toSentence('Song not found.')).toBe('Song not found.');
    expect(toSentence('Are you sure?')).toBe('Are you sure?');
  });

  it('trims whitespace', () => {
    expect(toSentence('  setlist name is required  ')).toBe('Setlist name is required.');
  });

  it('returns an empty string for missing or blank input', () => {
    expect(toSentence(undefined)).toBe('');
    expect(toSentence('   ')).toBe('');
  });
});
