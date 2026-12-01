import { describe, expect, it } from 'vitest';
import { toSentence } from './messages';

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
