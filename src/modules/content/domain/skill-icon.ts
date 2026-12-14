import { ContentDomainError } from './content-domain-error';
import { SafeSvg } from './safe-svg';
import { isBaseMediaKey } from '../../media/domain/media-key';

/** Absolute `http(s)` URL with a non-empty host; never throws. */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * A skill icon may be a safe inline SVG, a base media key, or an absolute
 * http(s) URL. Anything else is rejected.
 */
export function isSafeSkillIcon(value: string): boolean {
  if (isHttpUrl(value)) return true;
  if (isBaseMediaKey(value)) return true;
  try {
    SafeSvg.of(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Trims and validates a skill icon, throwing a single `ContentDomainError`
 * for every invalid shape (never leaking `SafeSvgDomainError`).
 */
export function assertSafeSkillIcon(value: string): string {
  const trimmed = value.trim();
  if (!isSafeSkillIcon(trimmed)) {
    throw new ContentDomainError(
      'SkillTechnology.iconSvg must be a safe inline SVG, a media key or an http(s) URL',
    );
  }
  return trimmed;
}
