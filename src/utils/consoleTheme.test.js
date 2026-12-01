import { describe, expect, it } from 'vitest';
import { THEME_CHOICES, normalizeThemeChoice, resolveTheme } from './consoleTheme';

describe('normalizeThemeChoice', () => {
  it('keeps the three known choices', () => {
    for (const choice of THEME_CHOICES) expect(normalizeThemeChoice(choice)).toBe(choice);
  });

  it('falls back to following the device for anything else', () => {
    expect(normalizeThemeChoice(null)).toBe('system');
    expect(normalizeThemeChoice('')).toBe('system');
    expect(normalizeThemeChoice('blue')).toBe('system');
  });
});

describe('resolveTheme', () => {
  it('uses an explicit choice whatever the device prefers', () => {
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('follows the device when the choice is System', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
  });

  it('treats an unknown stored value as System', () => {
    expect(resolveTheme('sepia', true)).toBe('dark');
  });
});
