import type { OpenAPIObject } from '@nestjs/swagger';
import { describe, expect, it } from 'vitest';

import { hideDisabledRegistrationPath } from './swagger';

const OPERATION = { responses: {} } as const;

function documentWithPaths(paths: OpenAPIObject['paths']): OpenAPIObject {
  return {
    openapi: '3.0.0',
    info: { title: 'resume-api-test', version: '0.0.0' },
    paths,
  };
}

describe('hideDisabledRegistrationPath', () => {
  it('removes POST /auth/register when registration is disabled, leaving other paths alone', () => {
    const document = documentWithPaths({
      '/auth/register': { post: OPERATION },
      '/auth/login': { post: OPERATION },
    });

    hideDisabledRegistrationPath(document, false);

    expect(document.paths['/auth/register']).toBeUndefined();
    expect(document.paths['/auth/login']).toEqual({ post: OPERATION });
  });

  it('keeps the document untouched when registration is enabled', () => {
    const paths = {
      '/auth/register': { post: OPERATION },
      '/auth/login': { post: OPERATION },
    };
    const document = documentWithPaths(paths);

    hideDisabledRegistrationPath(document, true);

    expect(document.paths['/auth/register']).toEqual({ post: OPERATION });
    expect(document.paths).toEqual(paths);
  });

  it('keeps the other operations of a mixed path item and removes only `post`', () => {
    const document = documentWithPaths({
      '/auth/register': { post: OPERATION, get: OPERATION },
    });

    hideDisabledRegistrationPath(document, false);

    expect(document.paths['/auth/register']).toEqual({ get: OPERATION });
  });

  it('returns the same document instance it mutated', () => {
    const document = documentWithPaths({ '/auth/register': { post: OPERATION } });

    expect(hideDisabledRegistrationPath(document, false)).toBe(document);
  });

  it('does not throw when the path is absent', () => {
    const document = documentWithPaths({ '/auth/login': { post: OPERATION } });

    expect(() => hideDisabledRegistrationPath(document, false)).not.toThrow();
    expect(document.paths['/auth/register']).toBeUndefined();
    expect(document.paths['/auth/login']).toEqual({ post: OPERATION });
  });
});
