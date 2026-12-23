import { describe, expect, it } from 'vitest';
import type { Response } from 'express';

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
import {
  AboutController,
  ContactController,
  JobController,
  ProjectController,
  SkillController,
  TechnologyController,
} from './content.controller';
import { SiteSettingsController } from './site-settings.controller';
import type {
  CreateJobUseCase,
  CreateProjectUseCase,
  DeleteJobUseCase,
  DeleteProjectUseCase,
  DeleteSkillCategoryUseCase,
  DeleteTechnologyUseCase,
  GetAboutUseCase,
  GetContactUseCase,
  GetJobUseCase,
  GetProjectUseCase,
  GetSiteSettingsUseCase,
  ListJobsUseCase,
  ListProjectsUseCase,
  ListSkillCategoriesUseCase,
  ListTechnologiesUseCase,
  UpdateJobUseCase,
  UpdateProjectUseCase,
  UpsertAboutUseCase,
  UpsertContactUseCase,
  UpsertSiteSettingsUseCase,
  UpsertSkillCategoryUseCase,
  UpsertTechnologyUseCase,
} from '../application/use-cases';

const AGGREGATES = [
  AboutContent,
  ContactContent,
  Project,
  SkillCategory,
  Job,
  Technology,
  SiteSettings,
];

function text(en: string, ru: string): LocalizedText {
  return LocalizedText.of({ en, ru });
}

const aboutProps: AboutContentProps = {
  id: 'singleton',
  fullName: 'Jane Doe',
  descriptions: [text('Hello', 'Привет')],
  stats: { years: text('10', '10') },
  statLabels: { years: text('Years', 'Лет') },
  ctaLabel: text('Contact me', 'Свяжитесь'),
  portrait: 'portrait.webp',
  stack: ['react', 'nodejs'],
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
};

const contactProps: ContactContentProps = {
  id: 'singleton',
  email: 'jane@example.com',
  texts: { intro: text('Intro', 'Интро') },
  formTexts: { name: text('Name', 'Имя') },
  socialLinks: { github: { name: 'GitHub', href: 'https://github.com/jane' } },
  updatedAt: new Date('2024-01-02T00:00:00.000Z'),
};

const projectProps: ProjectProps = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Portfolio',
  description: { en: 'A portfolio', ru: 'Портфолио' },
  techIcons: ['react', 'nestjs'],
  link: 'https://example.com',
  image: 'portfolio.webp',
  category: 'web',
  status: 'live',
  featured: true,
  role: { en: 'Developer', ru: 'Разработчик' },
  metrics: ['1k users'],
  year: 2024,
  createdAt: new Date('2024-01-03T00:00:00.000Z'),
  updatedAt: new Date('2024-01-04T00:00:00.000Z'),
};

const skillProps: SkillCategoryProps = {
  id: '22222222-2222-4222-8222-222222222222',
  category: 'frontend',
  categoryName: 'Frontend',
  technologies: [
    { name: 'React', iconSvg: '<svg></svg>', invertInDark: false, iconFilter: 'invert(1)' },
  ],
  updatedAt: new Date('2024-01-05T00:00:00.000Z'),
};

const jobProps: JobProps = {
  id: '33333333-3333-4333-8333-333333333333',
  company: 'ACME',
  position: { en: 'Engineer', ru: 'Инженер' },
  period: '2020 - 2024',
  startDate: new Date('2020-01-01T00:00:00.000Z'),
  endDate: new Date('2024-01-01T00:00:00.000Z'),
  description: { en: ['Built things'], ru: ['Строил вещи'] },
  technologies: ['typescript'],
  location: 'Remote',
  current: false,
  employmentType: 'Full-time',
  level: 'Senior',
  companyUrl: 'https://acme.example.com',
  featured: true,
  createdAt: new Date('2024-01-06T00:00:00.000Z'),
  updatedAt: new Date('2024-01-07T00:00:00.000Z'),
};

const technologyProps: TechnologyProps = {
  key: 'react',
  url: 'https://react.dev',
  invertInDark: true,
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

const res = { setHeader: (): void => undefined } as unknown as Response;

function captureResponse(): { res: Response; body: () => unknown } {
  let body: unknown;
  const response = {
    status: () => response,
    json: (value: unknown) => {
      body = value;
      return response;
    },
  } as unknown as Response;
  return { res: response, body: () => body };
}

function assertSerialized(value: unknown): void {
  if (value === null || value === undefined) {
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      assertSerialized(item);
    }
    return;
  }
  expect(typeof value).toBe('object');
  for (const Aggregate of AGGREGATES) {
    expect(value).not.toBeInstanceOf(Aggregate);
  }
  expect(Object.prototype.hasOwnProperty.call(value, 'props')).toBe(false);
}

describe('content controllers serialization invariant', () => {
  it('never returns a domain aggregate or its `props` wrapper', async () => {
    const about = AboutContent.reconstitute(aboutProps);
    const contact = ContactContent.reconstitute(contactProps);
    const project = Project.reconstitute(projectProps);
    const skill = SkillCategory.reconstitute(skillProps);
    const job = Job.reconstitute(jobProps);
    const technology = Technology.reconstitute(technologyProps);
    const siteSettings = SiteSettings.reconstitute(siteSettingsProps);

    const aboutController = new AboutController(
      executeStub<GetAboutUseCase>(about),
      executeStub<UpsertAboutUseCase>({ content: about, replacedMediaKey: null }),
    );
    const contactController = new ContactController(
      executeStub<GetContactUseCase>(contact),
      executeStub<UpsertContactUseCase>(contact),
    );
    const projectController = new ProjectController(
      executeStub<ListProjectsUseCase>([project]),
      executeStub<GetProjectUseCase>(project),
      executeStub<CreateProjectUseCase>(project),
      executeStub<UpdateProjectUseCase>(project),
      executeStub<DeleteProjectUseCase>(undefined),
    );
    const skillController = new SkillController(
      executeStub<ListSkillCategoriesUseCase>([skill]),
      executeStub<UpsertSkillCategoryUseCase>(skill),
      executeStub<DeleteSkillCategoryUseCase>(undefined),
    );
    const jobController = new JobController(
      executeStub<ListJobsUseCase>([job]),
      executeStub<GetJobUseCase>(job),
      executeStub<CreateJobUseCase>(job),
      executeStub<UpdateJobUseCase>(job),
      executeStub<DeleteJobUseCase>(undefined),
    );
    const technologyController = new TechnologyController(
      executeStub<ListTechnologiesUseCase>([technology]),
      executeStub<UpsertTechnologyUseCase>(technology),
      executeStub<DeleteTechnologyUseCase>(undefined),
    );
    const siteSettingsController = new SiteSettingsController(
      executeStub<GetSiteSettingsUseCase>(siteSettings),
      executeStub<UpsertSiteSettingsUseCase>(siteSettings),
    );

    const aboutRead = captureResponse();
    const contactRead = captureResponse();
    await aboutController.get(aboutRead.res);
    await contactController.get(contactRead.res);

    const results: unknown[] = [
      aboutRead.body(),
      await aboutController.upsert({ fullName: 'Jane Doe' }, res),
      contactRead.body(),
      await contactController.upsert({ email: 'jane@example.com' }),
      await projectController.listAll(),
      await projectController.getOne(projectProps.id),
      await projectController.createOne({
        title: 'Created',
        description: { en: 'd', ru: 'д' },
        techIcons: [],
        image: 'image.webp',
      }),
      await projectController.updateOne(projectProps.id, {}),
      await skillController.listAll(),
      await skillController.upsertOne({
        category: 'frontend',
        categoryName: 'Frontend',
        technologies: [{ name: 'React', iconSvg: '<svg></svg>' }],
      }),
      await jobController.listAll(),
      await jobController.getOne(jobProps.id),
      await jobController.createOne({
        company: 'ACME',
        position: { en: 'Engineer', ru: 'Инженер' },
        period: '2020 - 2024',
        startDate: '2020-01-01T00:00:00.000Z',
        description: { en: [], ru: [] },
        location: 'Remote',
        employmentType: 'Full-time',
        level: 'Senior',
      }),
      await jobController.updateOne(jobProps.id, {}),
      await technologyController.listAll(),
      await technologyController.upsertOne({ key: 'react', url: 'https://react.dev' }),
      await siteSettingsController.get(),
      await siteSettingsController.update({ resumeUrl: 'https://example.com/resume.pdf' }),
    ];

    for (const result of results) {
      assertSerialized(result);
    }

    await expect(projectController.removeOne(projectProps.id)).resolves.toBeUndefined();
    await expect(skillController.removeOne('frontend')).resolves.toBeUndefined();
    await expect(jobController.removeOne(jobProps.id)).resolves.toBeUndefined();
    await expect(technologyController.removeOne('react')).resolves.toBeUndefined();
  });

  it('returns null (not an aggregate) when a singleton is missing', async () => {
    const aboutController = new AboutController(
      executeStub<GetAboutUseCase>(null),
      executeStub<UpsertAboutUseCase>({ content: null, replacedMediaKey: null }),
    );
    const contactController = new ContactController(
      executeStub<GetContactUseCase>(null),
      executeStub<UpsertContactUseCase>(null),
    );

    const aboutRead = captureResponse();
    const contactRead = captureResponse();
    await aboutController.get(aboutRead.res);
    await contactController.get(contactRead.res);
    expect(aboutRead.body()).toBeNull();
    expect(contactRead.body()).toBeNull();
    assertSerialized(aboutRead.body());
    assertSerialized(contactRead.body());
  });
});
