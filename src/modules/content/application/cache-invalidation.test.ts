import { describe, expect, it, vi, type Mock } from 'vitest';

import {
  AboutContent,
  ContactContent,
  Job,
  Project,
  SkillCategory,
  Technology,
  type AboutContentProps,
  type ContactContentProps,
  type JobProps,
  type ProjectProps,
  type SkillCategoryProps,
  type TechnologyProps,
} from '../domain/aggregates';
import type {
  AboutRepository,
  ContactRepository,
  JobRepository,
  ProjectRepository,
  SkillCategoryRepository,
  TechnologyRepository,
} from '../domain/ports';
import type { ContentCacheInvalidator } from './ports';
import {
  CreateJobUseCase,
  CreateProjectUseCase,
  DeleteJobUseCase,
  DeleteProjectUseCase,
  DeleteSkillCategoryUseCase,
  DeleteTechnologyUseCase,
  UpdateJobUseCase,
  UpdateProjectUseCase,
  UpsertAboutUseCase,
  UpsertContactUseCase,
  UpsertSkillCategoryUseCase,
  UpsertTechnologyUseCase,
} from './use-cases';

function fakeInvalidator(): ContentCacheInvalidator & {
  invalidateContent: Mock<() => void>;
} {
  return { invalidateContent: vi.fn<() => void>() };
}

const aboutProps: AboutContentProps = {
  id: 'singleton',
  fullName: 'Jane Doe',
  descriptions: [],
  stats: {},
  ctaLabel: null,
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
  updatedAt: new Date('2024-01-03T00:00:00.000Z'),
};

const skillProps: SkillCategoryProps = {
  id: '22222222-2222-4222-8222-222222222222',
  category: 'frontend',
  categoryName: 'Frontend',
  technologies: [],
  updatedAt: new Date('2024-01-04T00:00:00.000Z'),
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
  updatedAt: new Date('2024-01-05T00:00:00.000Z'),
};

const technologyProps: TechnologyProps = {
  key: 'react',
  url: 'https://react.dev',
  updatedAt: new Date('2024-01-06T00:00:00.000Z'),
};

describe('content write use cases invalidate the content cache', () => {
  it('UpsertAboutUseCase invalidates once after creating', async () => {
    const repo: AboutRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertAboutUseCase(repo, cache);
    await uc.execute({ fullName: 'Jane Doe', descriptions: [], stats: {}, ctaLabel: null });
    expect(repo.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('UpsertAboutUseCase does not invalidate on an optimistic-concurrency conflict', async () => {
    const repo: AboutRepository = {
      get: vi.fn().mockResolvedValue(AboutContent.reconstitute(aboutProps)),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertAboutUseCase(repo, cache);
    await expect(
      uc.execute({
        expectedUpdatedAt: new Date('2020-01-01T00:00:00.000Z').toISOString(),
        fullName: 'Older Client',
      }),
    ).rejects.toThrow();
    expect(repo.save).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });

  it('UpsertAboutUseCase invalidates once after updating', async () => {
    const repo: AboutRepository = {
      get: vi.fn().mockResolvedValue(AboutContent.reconstitute(aboutProps)),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertAboutUseCase(repo, cache);
    await uc.execute({ fullName: 'Jane Updated' });
    expect(repo.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('UpsertContactUseCase invalidates once after create and after update', async () => {
    const createCache = fakeInvalidator();
    const createRepo: ContactRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    await new UpsertContactUseCase(createRepo, createCache).execute({
      email: 'jane@example.com',
    });
    expect(createCache.invalidateContent).toHaveBeenCalledOnce();

    const updateCache = fakeInvalidator();
    const updateRepo: ContactRepository = {
      get: vi.fn().mockResolvedValue(ContactContent.reconstitute(contactProps)),
      save: vi.fn().mockResolvedValue(undefined),
    };
    await new UpsertContactUseCase(updateRepo, updateCache).execute({ email: 'new@example.com' });
    expect(updateCache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('project use cases invalidate after a successful write or delete', async () => {
    const createCache = fakeInvalidator();
    const createRepo = {
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectRepository;
    await new CreateProjectUseCase(createRepo, createCache).execute({
      title: 'One',
      description: { en: 'desc', ru: 'опис' },
      techIcons: [],
      link: null,
      image: '',
      featured: false,
    });
    expect(createCache.invalidateContent).toHaveBeenCalledOnce();

    const updateCache = fakeInvalidator();
    const updateRepo = {
      findById: vi.fn().mockResolvedValue(Project.reconstitute(projectProps)),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectRepository;
    await new UpdateProjectUseCase(updateRepo, updateCache).execute({
      id: projectProps.id,
      title: 'Renamed',
    });
    expect(updateCache.invalidateContent).toHaveBeenCalledOnce();

    const missingCache = fakeInvalidator();
    const missingRepo = {
      findById: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectRepository;
    await expect(
      new UpdateProjectUseCase(missingRepo, missingCache).execute({ id: 'missing', title: 'X Y' }),
    ).rejects.toThrow();
    expect(missingCache.invalidateContent).not.toHaveBeenCalled();

    const deleteCache = fakeInvalidator();
    const deleteRepo = {
      findById: vi.fn().mockResolvedValue(Project.reconstitute(projectProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectRepository;
    await new DeleteProjectUseCase(deleteRepo, deleteCache).execute(projectProps.id);
    expect(deleteCache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('skill category use cases invalidate after a successful write or delete', async () => {
    const createCache = fakeInvalidator();
    const createRepo = {
      findByCategory: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as SkillCategoryRepository;
    await new UpsertSkillCategoryUseCase(createRepo, createCache).execute({
      category: 'frontend',
      categoryName: 'Frontend',
      technologies: [],
    });
    expect(createCache.invalidateContent).toHaveBeenCalledOnce();

    const updateCache = fakeInvalidator();
    const updateRepo = {
      findByCategory: vi.fn().mockResolvedValue(SkillCategory.reconstitute(skillProps)),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as SkillCategoryRepository;
    await new UpsertSkillCategoryUseCase(updateRepo, updateCache).execute({
      category: 'frontend',
      categoryName: 'Web Frontend',
      technologies: [],
    });
    expect(updateCache.invalidateContent).toHaveBeenCalledOnce();

    const deleteCache = fakeInvalidator();
    const deleteRepo = {
      findByCategory: vi.fn().mockResolvedValue(SkillCategory.reconstitute(skillProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as SkillCategoryRepository;
    await new DeleteSkillCategoryUseCase(deleteRepo, deleteCache).execute('frontend');
    expect(deleteCache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('job use cases invalidate after a successful write or delete', async () => {
    const createCache = fakeInvalidator();
    const createRepo = {
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as JobRepository;
    await new CreateJobUseCase(createRepo, createCache).execute({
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
    });
    expect(createCache.invalidateContent).toHaveBeenCalledOnce();

    const updateCache = fakeInvalidator();
    const updateRepo = {
      findById: vi.fn().mockResolvedValue(Job.reconstitute(jobProps)),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as JobRepository;
    await new UpdateJobUseCase(updateRepo, updateCache).execute({
      id: jobProps.id,
      company: 'ACME Corp',
    });
    expect(updateCache.invalidateContent).toHaveBeenCalledOnce();

    const missingCache = fakeInvalidator();
    const missingRepo = {
      findById: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as JobRepository;
    await expect(
      new UpdateJobUseCase(missingRepo, missingCache).execute({ id: 'missing', company: 'ACME' }),
    ).rejects.toThrow();
    expect(missingCache.invalidateContent).not.toHaveBeenCalled();

    const deleteCache = fakeInvalidator();
    const deleteRepo = {
      findById: vi.fn().mockResolvedValue(Job.reconstitute(jobProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as JobRepository;
    await new DeleteJobUseCase(deleteRepo, deleteCache).execute(jobProps.id);
    expect(deleteCache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('technology use cases invalidate after a successful write or delete', async () => {
    const createCache = fakeInvalidator();
    const createRepo = {
      findByKey: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as TechnologyRepository;
    await new UpsertTechnologyUseCase(createRepo, createCache).execute({
      key: 'react',
      url: 'https://react.dev',
    });
    expect(createCache.invalidateContent).toHaveBeenCalledOnce();

    const updateCache = fakeInvalidator();
    const updateRepo = {
      findByKey: vi.fn().mockResolvedValue(Technology.reconstitute(technologyProps)),
      save: vi.fn().mockResolvedValue(undefined),
    } as unknown as TechnologyRepository;
    await new UpsertTechnologyUseCase(updateRepo, updateCache).execute({
      key: 'react',
      url: 'https://react.dev/docs',
    });
    expect(updateCache.invalidateContent).toHaveBeenCalledOnce();

    const deleteCache = fakeInvalidator();
    const deleteRepo = {
      findByKey: vi.fn().mockResolvedValue(Technology.reconstitute(technologyProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as TechnologyRepository;
    await new DeleteTechnologyUseCase(deleteRepo, deleteCache).execute('react');
    expect(deleteCache.invalidateContent).toHaveBeenCalledOnce();
  });
});
