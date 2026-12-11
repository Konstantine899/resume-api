import { createHash } from 'node:crypto';

import type { Request, Response } from 'express';

import type { MediaObject } from '../domain/ports';

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';

/**
 * RFC 9110 §13.1.2: `If-None-Match` is a list of entity tags; `*` matches any
 * current representation, and weak validators compare by their opaque tag
 * (the `W/` prefix is ignored). Strong comparison would be needed to reject a
 * weak tag, but for a `GET` any match means "not modified".
 */
function etagMatches(header: string, etag: string): boolean {
  return header.split(',').some((raw) => {
    const value = raw.trim();
    if (value === '*') {
      return true;
    }
    const opaque = value.startsWith('W/') ? value.slice(2) : value;
    return opaque === etag;
  });
}

/**
 * Serves a media object with the headers fixed by plan D7: immutable cache,
 * strong ETag, nosniff, and a locked-down CSP for SVG.
 */
export function sendMedia(req: Request, res: Response, object: MediaObject): void {
  // TODO(perf): this hashes the whole object on every cache miss (O(n) per
  // request, CPU-bound for large media). If hotlink CPU becomes measurable,
  // persist a content hash at upload time or use a weak mtime+size validator;
  // do not rewrite the storage layer for this.
  const etag = `"${createHash('sha1').update(object.data).digest('hex')}"`;

  // Headers are set before the conditional check so a 304 repeats them
  // (RFC 9111 §4.3.4 asks a 304 to carry the representation's validators
  // and caching directives).
  res.setHeader('Cache-Control', IMMUTABLE_CACHE);
  res.setHeader('ETag', etag);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (object.mime === 'image/svg+xml') {
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  }

  const ifNoneMatch = req.headers['if-none-match'];
  const matches = typeof ifNoneMatch === 'string' && etagMatches(ifNoneMatch, etag);
  if (matches) {
    res.status(304).end();
    return;
  }

  res.type(object.mime).send(object.data);
}
