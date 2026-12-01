import { describe, expect, it } from 'vitest';
import { insertAtSelection } from './textInsert';

describe('insertAtSelection', () => {
  it('inserts inline text at the cursor and puts the cursor after it', () => {
    expect(insertAtSelection('Under lights', 6, 6, '[G]')).toEqual({ value: 'Under [G]lights', cursor: 9 });
  });

  it('replaces the selected text', () => {
    expect(insertAtSelection('Under the lights', 6, 9, '[G]')).toEqual({ value: 'Under [G] lights', cursor: 9 });
  });

  it('puts an own-line insertion on a new line when the cursor is mid-line', () => {
    expect(insertAtSelection('one\ntwo', 2, 2, '{Chorus}', { ownLine: true }))
      .toEqual({ value: 'on\n{Chorus}\ne\ntwo', cursor: 12 });
  });

  it('does not add extra blank lines at the start of a line', () => {
    expect(insertAtSelection('one\ntwo', 4, 4, '{Chorus}', { ownLine: true }))
      .toEqual({ value: 'one\n{Chorus}\ntwo', cursor: 13 });
  });

  it('works on an empty document', () => {
    expect(insertAtSelection('', 0, 0, '{Intro}', { ownLine: true })).toEqual({ value: '{Intro}\n', cursor: 8 });
  });

  it('clamps a selection that is out of range', () => {
    expect(insertAtSelection('abc', 10, 12, 'X')).toEqual({ value: 'abcX', cursor: 4 });
  });
});
