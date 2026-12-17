import { describe, expect, it, vi, type Mock } from 'vitest';

import { GetSiteSettingsUseCase, UpsertSiteSettingsUseCase } from './use-cases';
import type { ContentCacheInvalidator } from './ports';
import type { SiteSettingsRepository } from '../domain/ports';
import type { SiteSettings } from '../domain/aggregates';

function fakeInvalidator(): ContentCacheInvalidator & {
  invalidateContent: Mock<() => void>;
} {
  return { invalidateContent: vi.fn<() => void>() };
}

describe('SiteSettings use cases', () => {
  it('GetSiteSettings UseCase returns null when no record exists', async () => {
    const repository: SiteSettingsRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const uc = new GetSiteSettingsUseCase(repository);
    await expect(uc.execute()).resolves.toBeNull();
  });

  it('UpsertSiteSettings creates a new record when empty and invalidates the cache once', async () => {
    const repository: SiteSettingsRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertSiteSettingsUseCase(repository, cache);
    const result = await uc.execute({ resumeUrl: 'https://example.com/resume.pdf' });
    expect(result.resumeUrl).toBe('https://example.com/resume.pdf');
    expect(repository.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('UpsertSiteSettings updates an existing record and invalidates the cache once', async () => {
    const mut = {
      resumeUrl: 'https://example.com/old.pdf' as string | null,
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    };
    const existing = {
      toProps: () => ({
        id: 'singleton',
        resumeUrl: mut.resumeUrl,
        createdAt: new Date('2025-01-01T00:00:00Z'),
        updatedAt: mut.updatedAt,
      }),
      id: 'singleton',
      get resumeUrl() {
        return mut.resumeUrl;
      },
      createdAt: new Date('2025-01-01T00:00:00Z'),
      get updatedAt() {
        return mut.updatedAt;
      },
      update: (input: { resumeUrl?: string | null }) => {
        if (input.resumeUrl !== undefined) mut.resumeUrl = input.resumeUrl ?? null;
        mut.updatedAt = new Date();
      },
    } as unknown as SiteSettings;
    const repository: SiteSettingsRepository = {
      get: vi.fn().mockResolvedValue(existing),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertSiteSettingsUseCase(repository, cache);
    const result = await uc.execute({ resumeUrl: null });
    expect(result.resumeUrl).toBeNull();
    expect(repository.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('UpsertSiteSettings without resumeUrl saves nothing and does not invalidate', async () => {
    const existing = {
      toProps: () => ({
        id: 'singleton',
        resumeUrl: 'https://example.com/resume.pdf',
        createdAt: new Date('2025-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      }),
      id: 'singleton',
      resumeUrl: 'https://example.com/resume.pdf',
      createdAt: new Date('2025-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
      update: vi.fn(),
    } as unknown as SiteSettings;
    const repository: SiteSettingsRepository = {
      get: vi.fn().mockResolvedValue(existing),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertSiteSettingsUseCase(repository, cache);
    const result = await uc.execute({});
    expect(result.resumeUrl).toBe('https://example.com/resume.pdf');
    expect(repository.save).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });
});
