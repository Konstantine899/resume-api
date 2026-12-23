import { describe, expect, it } from 'vitest';

import { redactErrorMessage, stripUrlUserinfo } from './redaction';

describe('redactErrorMessage', () => {
  it('replaces connection strings containing credentials', () => {
    const output = redactErrorMessage(
      new Error('connect failed: postgresql://user:secret@db:5432/app'),
    );
    expect(output).toBe('connect failed: [redacted-connection-string]');
    expect(output).not.toContain('secret');
  });

  it('handles non-Error values and leaves credential-free messages intact', () => {
    expect(redactErrorMessage('EIO: disk error')).toBe('EIO: disk error');
    expect(redactErrorMessage('https://user:pass@host/path')).toBe('[redacted-connection-string]');
  });
});

describe('stripUrlUserinfo', () => {
  it('removes credentials but keeps scheme, host, path and query', () => {
    expect(stripUrlUserinfo('https://user:pass@cdn.example/assets/icon.webp?x=1')).toBe(
      'https://cdn.example/assets/icon.webp?x=1',
    );
    expect(stripUrlUserinfo('https://token@host/path')).toBe('https://host/path');
  });

  it('leaves URLs without userinfo and ordinary text untouched', () => {
    expect(stripUrlUserinfo('https://cdn.example/icon.webp')).toBe('https://cdn.example/icon.webp');
    expect(stripUrlUserinfo('plain text')).toBe('plain text');
  });
});
