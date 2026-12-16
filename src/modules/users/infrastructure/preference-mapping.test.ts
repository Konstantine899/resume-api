import { describe, expect, it } from 'vitest';

import { UserDomainError } from '../domain/user';
import { toDbLanguage, toDbTheme, toDomainLanguage, toDomainTheme } from './preference-mapping';

describe('preference mapping', () => {
  it('round-trips the theme in both directions', () => {
    expect(toDomainTheme('LIGHT')).toBe('light');
    expect(toDbTheme('light')).toBe('LIGHT');
    expect(toDomainTheme('DARK')).toBe('dark');
    expect(toDbTheme('dark')).toBe('DARK');
  });

  it('round-trips the language in both directions', () => {
    expect(toDomainLanguage('EN')).toBe('en');
    expect(toDbLanguage('en')).toBe('EN');
    expect(toDomainLanguage('RU')).toBe('ru');
    expect(toDbLanguage('ru')).toBe('RU');
  });

  it('throws for an unknown stored theme', () => {
    expect(() => toDomainTheme('SYSTEM')).toThrow(UserDomainError);
  });

  it('throws for an unknown stored language', () => {
    expect(() => toDomainLanguage('DE')).toThrow(UserDomainError);
  });
});
