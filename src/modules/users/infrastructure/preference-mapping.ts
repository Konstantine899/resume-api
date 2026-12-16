import { UserDomainError, type UserLanguage, type UserTheme } from '../domain/user';

/** Database representation of `UserTheme` (Prisma enum `Theme`). */
export type DbTheme = 'LIGHT' | 'DARK';

/** Database representation of `UserLanguage` (Prisma enum `Language`). */
export type DbLanguage = 'EN' | 'RU';

/** Maps the stored theme to the domain theme; unknown values are an error. */
export function toDomainTheme(theme: string): UserTheme {
  if (theme === 'LIGHT') {
    return 'light';
  }
  if (theme === 'DARK') {
    return 'dark';
  }
  throw new UserDomainError(`Unknown theme from storage: ${theme}`);
}

/** Maps the domain theme to the stored theme; unknown values are an error. */
export function toDbTheme(theme: UserTheme): DbTheme {
  if (theme === 'light') {
    return 'LIGHT';
  }
  if (theme === 'dark') {
    return 'DARK';
  }
  throw new UserDomainError(`Unknown theme: ${String(theme)}`);
}

/** Maps the stored language to the domain language; unknown values are an error. */
export function toDomainLanguage(language: string): UserLanguage {
  if (language === 'EN') {
    return 'en';
  }
  if (language === 'RU') {
    return 'ru';
  }
  throw new UserDomainError(`Unknown language from storage: ${language}`);
}

/** Maps the domain language to the stored language; unknown values are an error. */
export function toDbLanguage(language: UserLanguage): DbLanguage {
  if (language === 'en') {
    return 'EN';
  }
  if (language === 'ru') {
    return 'RU';
  }
  throw new UserDomainError(`Unknown language: ${String(language)}`);
}
