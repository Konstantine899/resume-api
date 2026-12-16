import { BadRequestException, HttpException, ServiceUnavailableException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import { Rfc7807ExceptionFilter } from './rfc7807-exception.filter';

interface CapturedResponse {
  status: number;
  contentType: string;
  body: Record<string, unknown>;
}

/** Runs the filter against a mocked HTTP host and captures the written body. */
function run(exception: unknown, originalUrl = '/users/me/preferences?debug=1'): CapturedResponse {
  const captured: CapturedResponse = { status: 0, contentType: '', body: {} };
  const response = {
    status: vi.fn((status: number) => {
      captured.status = status;
      return response;
    }),
    type: vi.fn((contentType: string) => {
      captured.contentType = contentType;
      return response;
    }),
    json: vi.fn((body: Record<string, unknown>) => {
      captured.body = body;
      return response;
    }),
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => ({ originalUrl }),
    }),
  } as unknown as ArgumentsHost;

  new Rfc7807ExceptionFilter().catch(exception, host);
  return captured;
}

describe('Rfc7807ExceptionFilter', () => {
  it('derives the title from the status when a 4xx object omits `error`', () => {
    const captured = run(
      new BadRequestException({ tag: 'messages.validation', message: 'invalid' }),
    );

    expect(captured.status).toBe(400);
    expect(captured.contentType).toBe('application/problem+json');
    expect(captured.body).toEqual({
      type: 'urn:resume-api:messages.validation',
      title: 'Bad Request',
      status: 400,
      detail: 'invalid',
      instance: '/users/me/preferences',
    });
  });

  it('lets an explicit `error` win over the status-phrase fallback', () => {
    const captured = run(
      new BadRequestException({ error: 'Validation Failed', message: 'invalid' }),
    );

    expect(captured.status).toBe(400);
    expect(captured.body.title).toBe('Validation Failed');
    expect(captured.body.title).not.toBe('Bad Request');
    expect(captured.body.type).toBe('about:blank');
  });

  it('uses a string exception response verbatim as title and detail', () => {
    const captured = run(new HttpException('plain message', 400));

    expect(captured.status).toBe(400);
    expect(captured.contentType).toBe('application/problem+json');
    expect(captured.body.title).toBe('plain message');
    expect(captured.body.detail).toBe('plain message');
    expect(captured.body.type).toBe('about:blank');
  });

  it('falls back to `Error` when the status has no stock phrase', () => {
    const captured = run(new HttpException({ message: 'client closed request' }, 499));

    expect(captured.status).toBe(499);
    expect(captured.body.title).toBe('Error');
    expect(captured.body.detail).toBe('client closed request');
  });

  it('maps a named domain error to its status and title', () => {
    const captured = run({ name: 'MessageNotFoundError', message: 'gone' });

    expect(captured.status).toBe(404);
    expect(captured.body.title).toBe('Not Found');
    expect(captured.body.detail).toBe('gone');
  });

  it('still masks 5xx titles and details even when the body carries no `error`', () => {
    const captured = run(new ServiceUnavailableException({ status: 'error', checks: {} }));

    expect(captured.status).toBe(503);
    expect(captured.body.title).toBe('Internal Server Error');
    expect(captured.body.detail).toBe('Internal server error.');
  });

  it('masks a generic thrown Error as a generic 500', () => {
    const captured = run(new Error('boom'));

    expect(captured.status).toBe(500);
    expect(captured.body.type).toBe('about:blank');
    expect(captured.body.title).toBe('Internal Server Error');
    expect(captured.body.detail).toBe('Internal server error.');
  });
});
