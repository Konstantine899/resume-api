import { describe, expect, it } from 'vitest';
import type { Response } from 'express';

import { IS_PUBLIC_KEY } from '../../auth/presentation/public.decorator';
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

function createController(options?: {
  about?: unknown;
  contact?: unknown;
  projects?: unknown[];
  skills?: unknown[];
  jobs?: unknown[];
  technologies?: unknown[];
  siteSettings?: unknown;
}): PublicContentController {
  return new PublicContentController(
    executeStub<GetAboutUseCase>(options?.about ?? null),
    executeStub<GetContactUseCase>(options?.contact ?? null),
    executeStub<ListProjectsUseCase>(options?.projects ?? []),
    executeStub<ListSkillCategoriesUseCase>(options?.skills ?? []),
    executeStub<ListJobsUseCase>(options?.jobs ?? []),
    executeStub<ListTechnologiesUseCase>(options?.technologies ?? []),
    executeStub<GetSiteSettingsUseCase>(options?.siteSettings ?? null),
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
});
