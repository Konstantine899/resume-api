import { describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';

import { IS_PUBLIC_KEY } from '../../auth/presentation/public.decorator';
import type { CacheStore } from '../../cache-sync/domain/ports';
import { InMemoryCacheStore } from '../../cache-sync/infrastructure/in-memory-cache.store';
import {
  AboutContent,
  ContactContent,
  Job,
  Project,
  SiteSettings,
  SkillCategory,
  Technology,
  type AboutContentProps,
  type ContactContentProps,
  type JobProps,
  type ProjectProps,
  type SiteSettingsProps,
  type SkillCategoryProps,
  type TechnologyProps,
} from '../domain/aggregates';
import { LocalizedText } from '../domain/localized-text';
import type {
  GetAboutUseCase,
  GetContactUseCase,
  GetSiteSettingsUseCase,
  ListJobsUseCase,
  ListProjectsUseCase,
  ListSkillCategoriesUseCase,
  ListTechnologiesUseCase,
} from '../application/use-cases';
import { PublicContentController } from './public-content.controller';

function text(en: string, ru: string): LocalizedText {
  return LocalizedText.of({ en, ru });
}

const aboutProps: AboutContentProps = {
  id: 'singleton',
  fullName: 'Jane Doe',
  descriptions: [text('Hello', 'Привет')],
  stats: {},
  ctaLabel: null,
  stack: ['react'],
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
};

const contactProps: ContactContentProps = {
  id: 'singleton',
  email: 'jane@example.com',
  texts: {},
  formTexts: {},
  socialLinks: {},
  updatedAt: new Date('2024-01-02T00:00:00.000Z'),
};

const projectProps: ProjectProps = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Portfolio',
  description: { en: 'A portfolio', ru: 'Портфолио' },
  techIcons: [],
  link: null,
  image: 'portfolio.webp',
  featured: false,
  updatedAt: new Date('2024-01-04T00:00:00.000Z'),
};

const skillProps: SkillCategoryProps = {
  id: '22222222-2222-4222-8222-222222222222',
  category: 'frontend',
  categoryName: 'Frontend',
  technologies: [],
  updatedAt: new Date('2024-01-05T00:00:00.000Z'),
};

const jobProps: JobProps = {
  id: '33333333-3333-4333-8333-333333333333',
  company: 'ACME',
  position: { en: 'Engineer', ru: 'Инженер' },
  period: '2020 - 2024',
  startDate: new Date('2020-01-01T00:00:00.000Z'),
  endDate: null,
  description: { en: [], ru: [] },
  technologies: [],
  location: 'Remote',
  current: false,
  employmentType: 'Full-time',
  level: 'Senior',
  featured: false,
  updatedAt: new Date('2024-01-07T00:00:00.000Z'),
};

const technologyProps: TechnologyProps = {
  key: 'react',
  url: 'https://react.dev',
  updatedAt: new Date('2024-01-08T00:00:00.000Z'),
};

const siteSettingsProps: SiteSettingsProps = {
  id: 'singleton',
  resumeUrl: 'https://example.com/resume.pdf',
  createdAt: new Date('2024-01-09T00:00:00.000Z'),
  updatedAt: new Date('2024-01-10T00:00:00.000Z'),
};

function executeStub<T>(result: unknown): T {
  return { execute: async () => result } as unknown as T;
}

interface SpyUseCase<T> {
  useCase: T;
  execute: ReturnType<typeof vi.fn>;
}

function spyUseCase<T>(result: unknown): SpyUseCase<T> {
  const execute = vi.fn(async () => result);
  return { useCase: { execute } as unknown as T, execute };
}

function newCache(): CacheStore {
  return new InMemoryCacheStore({ ttlMs: 30_000, maxEntries: 64 });
}

function createController(
  options?: {
    about?: unknown;
    contact?: unknown;
    projects?: unknown[];
    skills?: unknown[];
    jobs?: unknown[];
    technologies?: unknown[];
    siteSettings?: unknown;
  },
  cache: CacheStore = newCache(),
): PublicContentController {
  return new PublicContentController(
    executeStub<GetAboutUseCase>(options?.about ?? null),
    executeStub<GetContactUseCase>(options?.contact ?? null),
    executeStub<ListProjectsUseCase>(options?.projects ?? []),
    executeStub<ListSkillCategoriesUseCase>(options?.skills ?? []),
    executeStub<ListJobsUseCase>(options?.jobs ?? []),
    executeStub<ListTechnologiesUseCase>(options?.technologies ?? []),
    executeStub<GetSiteSettingsUseCase>(options?.siteSettings ?? null),
    cache,
  );
}

interface FakeResponse {
  response: Response;
  statuses: number[];
  headers: Record<string, string>;
  jsonBody: () => unknown;
  ended: () => boolean;
}

function createResponse(): FakeResponse {
  const statuses: number[] = [];
  const headers: Record<string, string> = {};
  let jsonBody: unknown;
  let ended = false;
  const response = {
    status: (code: number): void => {
      statuses.push(code);
    },
    setHeader: (name: string, value: string): void => {
      headers[name] = value;
    },
    json: (body: unknown): void => {
      jsonBody = body;
    },
    end: (): void => {
      ended = true;
    },
  } as unknown as Response;
  return {
    response,
    statuses,
    headers,
    jsonBody: () => jsonBody,
    ended: () => ended,
  };
}

const HANDLERS = ['about', 'contact', 'projects', 'skills', 'jobs', 'technologies', 'siteSettings'];

describe('PublicContentController', () => {
  it('marks every handler @Public() and never the class', () => {
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, PublicContentController)).toBeUndefined();
    const prototype = PublicContentController.prototype as unknown as Record<string, object>;
    for (const name of HANDLERS) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, prototype[name])).toBe(true);
    }
  });

  it('returns a plain mapped object and cache headers for a singleton', async () => {
    const controller = createController({ about: AboutContent.reconstitute(aboutProps) });
    const fake = createResponse();

    await controller.about(fake.response);

    expect(fake.jsonBody()).toEqual({
      fullName: 'Jane Doe',
      descriptions: [{ en: 'Hello', ru: 'Привет' }],
      stats: {},
      ctaLabel: null,
      stack: ['react'],
    });
    expect(fake.statuses).toContain(200);
    expect(fake.ended()).toBe(false);
    expect(fake.headers['Cache-Control']).toBe('public, max-age=0, must-revalidate');
    expect(fake.headers['Last-Modified']).toBe(aboutProps.updatedAt.toUTCString());
    expect(Object.prototype.hasOwnProperty.call(fake.jsonBody(), 'props')).toBe(false);
  });

  it('answers 204 with no body when a singleton is missing', async () => {
    const controller = createController({ about: null });
    const fake = createResponse();

    await controller.about(fake.response);

    expect(fake.statuses).toContain(204);
    expect(fake.ended()).toBe(true);
    expect(fake.jsonBody()).toBeUndefined();
    expect(fake.headers['Cache-Control']).toBeUndefined();
  });

  it('answers 200 [] for an empty collection without Last-Modified', async () => {
    const controller = createController({ projects: [] });
    const fake = createResponse();

    await controller.projects(fake.response);

    expect(fake.jsonBody()).toEqual([]);
    expect(fake.statuses).toContain(200);
    expect(fake.headers['Cache-Control']).toBe('public, max-age=0, must-revalidate');
    expect(fake.headers['Last-Modified']).toBeUndefined();
  });

  it('maps collections to plain objects and uses the max updatedAt', async () => {
    const older = Project.reconstitute(projectProps);
    const newer = Project.reconstitute({
      ...projectProps,
      id: '44444444-4444-4444-8444-444444444444',
      updatedAt: new Date('2024-02-01T00:00:00.000Z'),
    });
    const controller = createController({ projects: [older, newer] });
    const fake = createResponse();

    await controller.projects(fake.response);

    const body = fake.jsonBody() as unknown[];
    expect(body).toHaveLength(2);
    for (const item of body) {
      expect(Object.prototype.hasOwnProperty.call(item, 'props')).toBe(false);
    }
    expect(fake.headers['Last-Modified']).toBe(new Date('2024-02-01T00:00:00.000Z').toUTCString());
  });

  it('maps contact, jobs, skills, technologies and site settings', async () => {
    const controller = createController({
      contact: ContactContent.reconstitute(contactProps),
      jobs: [Job.reconstitute(jobProps)],
      skills: [SkillCategory.reconstitute(skillProps)],
      technologies: [Technology.reconstitute(technologyProps)],
      siteSettings: SiteSettings.reconstitute(siteSettingsProps),
    });

    const contact = createResponse();
    const jobs = createResponse();
    const skills = createResponse();
    const technologies = createResponse();
    const siteSettings = createResponse();

    await controller.contact(contact.response);
    await controller.jobs(jobs.response);
    await controller.skills(skills.response);
    await controller.technologies(technologies.response);
    await controller.siteSettings(siteSettings.response);

    expect(contact.jsonBody()).toEqual({
      email: 'jane@example.com',
      texts: {},
      formTexts: {},
      socialLinks: {},
    });
    expect(jobs.jsonBody()).toHaveLength(1);
    expect(skills.jsonBody()).toHaveLength(1);
    expect(technologies.jsonBody()).toHaveLength(1);
    expect(siteSettings.jsonBody()).toEqual({ resumeUrl: 'https://example.com/resume.pdf' });
    for (const fake of [contact, jobs, skills, technologies, siteSettings]) {
      expect(Object.prototype.hasOwnProperty.call(fake.jsonBody(), 'props')).toBe(false);
    }
  });

  it('answers 204 for missing contact and site settings', async () => {
    const controller = createController({ contact: null, siteSettings: null });
    const contact = createResponse();
    const siteSettings = createResponse();

    await controller.contact(contact.response);
    await controller.siteSettings(siteSettings.response);

    expect(contact.statuses).toContain(204);
    expect(contact.ended()).toBe(true);
    expect(siteSettings.statuses).toContain(204);
    expect(siteSettings.ended()).toBe(true);
  });

  it('serves a cached hit without running the use case again', async () => {
    const cache = newCache();
    const about = spyUseCase<GetAboutUseCase>(AboutContent.reconstitute(aboutProps));
    const controller = new PublicContentController(
      about.useCase,
      executeStub<GetContactUseCase>(null),
      executeStub<ListProjectsUseCase>([]),
      executeStub<ListSkillCategoriesUseCase>([]),
      executeStub<ListJobsUseCase>([]),
      executeStub<ListTechnologiesUseCase>([]),
      executeStub<GetSiteSettingsUseCase>(null),
      cache,
    );

    const first = createResponse();
    const second = createResponse();
    await controller.about(first.response);
    await controller.about(second.response);

    expect(about.execute).toHaveBeenCalledOnce();
    expect(second.jsonBody()).toEqual(first.jsonBody());
    expect(second.statuses).toContain(200);
    expect(second.headers['Cache-Control']).toBe('public, max-age=0, must-revalidate');
    expect(second.headers['Last-Modified']).toBe(aboutProps.updatedAt.toUTCString());
    expect(cache.stats('content').entries).toBe(1);
  });

  it('replays a cached 204 for a missing singleton', async () => {
    const cache = newCache();
    const siteSettings = spyUseCase<GetSiteSettingsUseCase>(null);
    const controller = new PublicContentController(
      executeStub<GetAboutUseCase>(null),
      executeStub<GetContactUseCase>(null),
      executeStub<ListProjectsUseCase>([]),
      executeStub<ListSkillCategoriesUseCase>([]),
      executeStub<ListJobsUseCase>([]),
      executeStub<ListTechnologiesUseCase>([]),
      siteSettings.useCase,
      cache,
    );

    const first = createResponse();
    const second = createResponse();
    await controller.siteSettings(first.response);
    await controller.siteSettings(second.response);

    expect(siteSettings.execute).toHaveBeenCalledOnce();
    for (const fake of [first, second]) {
      expect(fake.statuses).toContain(204);
      expect(fake.ended()).toBe(true);
      expect(fake.jsonBody()).toBeUndefined();
      expect(fake.headers['Cache-Control']).toBeUndefined();
      expect(fake.headers['Last-Modified']).toBeUndefined();
    }
  });

  it('replays a cached empty collection as 200 [] without Last-Modified', async () => {
    const cache = newCache();
    const projects = spyUseCase<ListProjectsUseCase>([]);
    const controller = new PublicContentController(
      executeStub<GetAboutUseCase>(null),
      executeStub<GetContactUseCase>(null),
      projects.useCase,
      executeStub<ListSkillCategoriesUseCase>([]),
      executeStub<ListJobsUseCase>([]),
      executeStub<ListTechnologiesUseCase>([]),
      executeStub<GetSiteSettingsUseCase>(null),
      cache,
    );

    const first = createResponse();
    const second = createResponse();
    await controller.projects(first.response);
    await controller.projects(second.response);

    expect(projects.execute).toHaveBeenCalledOnce();
    for (const fake of [first, second]) {
      expect(fake.jsonBody()).toEqual([]);
      expect(fake.statuses).toContain(200);
      expect(fake.headers['Cache-Control']).toBe('public, max-age=0, must-revalidate');
      expect(fake.headers['Last-Modified']).toBeUndefined();
    }
  });

  it('ignores a write that races the load (stale generation is not cached)', async () => {
    const cache = newCache();
    const about = spyUseCase<GetAboutUseCase>(undefined);
    about.execute.mockImplementation(async () => {
      // A write invalidates between the generation snapshot and the set.
      cache.invalidate('content');
      return AboutContent.reconstitute(aboutProps);
    });
    const controller = new PublicContentController(
      about.useCase,
      executeStub<GetContactUseCase>(null),
      executeStub<ListProjectsUseCase>([]),
      executeStub<ListSkillCategoriesUseCase>([]),
      executeStub<ListJobsUseCase>([]),
      executeStub<ListTechnologiesUseCase>([]),
      executeStub<GetSiteSettingsUseCase>(null),
      cache,
    );

    const first = createResponse();
    await controller.about(first.response);

    expect(cache.stats('content').entries).toBe(0);
    expect(first.statuses).toContain(200);

    about.execute.mockImplementation(async () => AboutContent.reconstitute(aboutProps));
    const second = createResponse();
    await controller.about(second.response);

    expect(about.execute).toHaveBeenCalledTimes(2);
    expect(cache.stats('content').entries).toBe(1);
  });

  it('does not cache a failed load and recovers on the next request', async () => {
    const cache = newCache();
    const about = spyUseCase<GetAboutUseCase>(undefined);
    about.execute.mockRejectedValueOnce(new Error('database unavailable'));
    const controller = new PublicContentController(
      about.useCase,
      executeStub<GetContactUseCase>(null),
      executeStub<ListProjectsUseCase>([]),
      executeStub<ListSkillCategoriesUseCase>([]),
      executeStub<ListJobsUseCase>([]),
      executeStub<ListTechnologiesUseCase>([]),
      executeStub<GetSiteSettingsUseCase>(null),
      cache,
    );

    const failing = createResponse();
    await expect(controller.about(failing.response)).rejects.toThrow('database unavailable');
    expect(cache.stats('content').entries).toBe(0);
    expect(failing.jsonBody()).toBeUndefined();

    about.execute.mockImplementation(async () => AboutContent.reconstitute(aboutProps));
    const recovered = createResponse();
    await controller.about(recovered.response);

    expect(recovered.statuses).toContain(200);
    expect(cache.stats('content').entries).toBe(1);
  });

  it('caches each public route under its own fixed key', async () => {
    const cache = newCache();
    const controller = createController(
      {
        about: AboutContent.reconstitute(aboutProps),
        contact: ContactContent.reconstitute(contactProps),
        projects: [Project.reconstitute(projectProps)],
        skills: [SkillCategory.reconstitute(skillProps)],
        jobs: [Job.reconstitute(jobProps)],
        technologies: [Technology.reconstitute(technologyProps)],
        siteSettings: SiteSettings.reconstitute(siteSettingsProps),
      },
      cache,
    );

    const responses = HANDLERS.map(() => createResponse());
    await controller.about(responses[0].response);
    await controller.contact(responses[1].response);
    await controller.projects(responses[2].response);
    await controller.skills(responses[3].response);
    await controller.jobs(responses[4].response);
    await controller.technologies(responses[5].response);
    await controller.siteSettings(responses[6].response);

    expect(cache.stats('content').entries).toBe(7);
  });
});
