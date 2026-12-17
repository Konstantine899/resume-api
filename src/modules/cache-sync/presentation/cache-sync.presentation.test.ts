import 'reflect-metadata';

import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import type { Response } from 'express';
import { describe, expect, it, vi } from 'vitest';

import { IS_AUTHENTICATED_KEY } from '../../auth/presentation/authenticated.decorator';
import { IS_PUBLIC_KEY } from '../../auth/presentation/public.decorator';
import type { DetailedHealthService } from '../application/detailed-health.service';
import type { MetricsService } from '../application/metrics.service';
import type { DetailedHealthReport } from '../domain/ports';
import { PROMETHEUS_CONTENT_TYPE } from '../domain/prometheus-format';
import { DetailedHealthController } from './detailed-health.controller';
import { MetricsController } from './metrics.controller';

type ControllerClass = { name: string; prototype: object };

function handlerNames(controller: ControllerClass): string[] {
  const prototype = controller.prototype as Record<string, unknown>;
  return Object.getOwnPropertyNames(prototype).filter((name) => {
    if (name === 'constructor') {
      return false;
    }
    const descriptor = Object.getOwnPropertyDescriptor(prototype, name);
    return typeof descriptor?.value === 'function';
  });
}

function fakeResponse(): {
  res: Response;
  headers: Record<string, string>;
  jsonBody: unknown;
  sendBody: unknown;
  statusCode: number | undefined;
} {
  const headers: Record<string, string> = {};
  const state = {
    headers,
    jsonBody: undefined as unknown,
    sendBody: undefined as unknown,
    statusCode: undefined as number | undefined,
  };
  const res = {
    setHeader: vi.fn((name: string, value: string) => {
      headers[name] = value;
      return res;
    }),
    status: vi.fn((code: number) => {
      state.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      state.jsonBody = body;
      return res;
    }),
    send: vi.fn((body: unknown) => {
      state.sendBody = body;
      return res;
    }),
  } as unknown as Response;
  return Object.assign(state, { res });
}

describe('cache-sync controllers access posture', () => {
  for (const controller of [DetailedHealthController, MetricsController]) {
    it(`${controller.name} carries no public/authenticated marker or route guards`, () => {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, controller)).toBeUndefined();
      expect(Reflect.getMetadata(IS_AUTHENTICATED_KEY, controller)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, controller)).toBeUndefined();

      const prototype = controller.prototype as unknown as Record<string, unknown>;
      for (const name of handlerNames(controller)) {
        const handler = prototype[name] as object;
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        expect(Reflect.getMetadata(IS_AUTHENTICATED_KEY, handler)).toBeUndefined();
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      }
    });
  }

  it('registers GET health/detailed and GET metrics', () => {
    expect(Reflect.getMetadata(PATH_METADATA, DetailedHealthController)).toBe('health');
    expect(Reflect.getMetadata(PATH_METADATA, DetailedHealthController.prototype.detailed)).toBe(
      'detailed',
    );
    expect(Reflect.getMetadata(METHOD_METADATA, DetailedHealthController.prototype.detailed)).toBe(
      RequestMethod.GET,
    );

    expect(Reflect.getMetadata(PATH_METADATA, MetricsController)).toBe('metrics');
    expect(Reflect.getMetadata(PATH_METADATA, MetricsController.prototype.render)).toBe('/');
    expect(Reflect.getMetadata(METHOD_METADATA, MetricsController.prototype.render)).toBe(
      RequestMethod.GET,
    );
  });
});

describe('DetailedHealthController', () => {
  const report: DetailedHealthReport = {
    status: 'ok',
    checks: { database: 'up', uploads: 'up' },
    cache: {
      entries: 0,
      maxEntries: 64,
      ttlMs: 30_000,
      generation: 1,
      hits: 0,
      misses: 0,
      sets: 0,
      evictions: 0,
      expirations: 0,
      invalidations: 0,
    },
    uptimeSeconds: 10,
    app: { name: 'resume-api', version: '0.1.0' },
  };

  it('returns 200 with the report and Cache-Control: no-store', async () => {
    const service = {
      execute: vi.fn(async () => report),
    } as unknown as DetailedHealthService;
    const controller = new DetailedHealthController(service);
    const fake = fakeResponse();

    await controller.detailed(fake.res);

    expect(fake.statusCode).toBe(200);
    expect(fake.headers['Cache-Control']).toBe('no-store');
    expect(fake.jsonBody).toEqual(report);
    expect(service.execute).toHaveBeenCalledTimes(1);
  });
});

describe('MetricsController', () => {
  it('returns 200 as plain Prometheus text with no-store', () => {
    const body = '# HELP resume_api_build_info Build information\nresume_api_build_info 1\n';
    const service = {
      render: vi.fn(() => body),
    } as unknown as MetricsService;
    const controller = new MetricsController(service);
    const fake = fakeResponse();

    controller.render(fake.res);

    expect(fake.statusCode).toBe(200);
    expect(fake.headers['Content-Type']).toBe(PROMETHEUS_CONTENT_TYPE);
    expect(fake.headers['Cache-Control']).toBe('no-store');
    expect(fake.sendBody).toBe(body);
    expect(fake.jsonBody).toBeUndefined();
  });
});
