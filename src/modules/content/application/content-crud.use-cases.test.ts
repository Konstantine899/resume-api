import { describe, expect, it, vi, type Mock } from 'vitest';

import {
  Job,
  Project,
  SkillCategory,
  Technology,
  type JobProps,
  type ProjectProps,
  type SkillCategoryProps,
  type TechnologyProps,
} from '../domain/aggregates';
import { ContentDomainError } from '../domain/content-domain-error';
import type {
  AboutRepository,
  ContactRepository,
  JobRepository,
  ProjectRepository,
  SkillCategoryRepository,
  TechnologyRepository,
} from '../domain/ports';
import type { ContentCacheInvalidator } from './ports';
import { ContentNotFoundError } from './errors';
import {
  DeleteJobUseCase,
  DeleteProjectUseCase,
  DeleteSkillCategoryUseCase,
  DeleteTechnologyUseCase,
  UpdateJobUseCase,
  UpdateProjectUseCase,
  UpsertAboutUseCase,
  UpsertContactUseCase,
  UpsertTechnologyUseCase,
} from './use-cases';

function fakeInvalidator(): ContentCacheInvalidator & {
  invalidateContent: Mock<() => void>;
} {
  return { invalidateContent: vi.fn<() => void>() };
}

const projectProps: ProjectProps = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Portfolio',
  description: { en: 'desc', ru: 'опис' },
  techIcons: [],
  link: null,
  image: 'cover.webp',
  featured: false,
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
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
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
};

const skillProps: SkillCategoryProps = {
  id: '22222222-2222-4222-8222-222222222222',
  category: 'frontend',
  categoryName: 'Frontend',
  technologies: [],
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
};

const technologyProps: TechnologyProps = {
  key: 'react',
  url: 'https://react.dev',
  invertInDark: true,
  updatedAt: new Date('2024-01-01T00:00:00.000Z'),
};

describe('UpsertAboutUseCase on an empty database', () => {
  it('creates a partial document with safe defaults', async () => {
    const repo: AboutRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const result = await new UpsertAboutUseCase(repo, cache).execute({ fullName: 'Jane Doe' });
    expect(result.content.descriptions).toEqual([]);
    expect(result.content.stats).toEqual({});
    expect(result.content.ctaLabel).toBeNull();
    expect(result.replacedMediaKey).toBeNull();
    expect(repo.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('rejects a partial body missing fullName with a domain error (400, not 500)', async () => {
    const repo: AboutRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertAboutUseCase(repo, cache);
    await expect(uc.execute({})).rejects.toBeInstanceOf(ContentDomainError);
    expect(repo.save).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });
});

describe('UpsertContactUseCase on an empty database', () => {
  it('creates a partial document with safe defaults', async () => {
    const repo: ContactRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const result = await new UpsertContactUseCase(repo, cache).execute({
      email: 'jane@example.com',
    });
    expect(result.texts).toEqual({});
    expect(result.formTexts).toEqual({});
    expect(result.socialLinks).toEqual({});
    expect(repo.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('rejects a partial body missing email with a domain error (400, not 500)', async () => {
    const repo: ContactRepository = {
      get: vi.fn().mockResolvedValue(null),
      save: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const uc = new UpsertContactUseCase(repo, cache);
    await expect(uc.execute({})).rejects.toBeInstanceOf(ContentDomainError);
    expect(repo.save).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });
});

describe('UpsertTechnologyUseCase partial merge', () => {
  it('preserves invertInDark when updating an existing technology', async () => {
    const repo: TechnologyRepository = {
      findByKey: vi
        .fn()
        .mockResolvedValue(
          Technology.reconstitute({ ...technologyProps, url: 'https://react.dev' }),
        ),
      list: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const result = await new UpsertTechnologyUseCase(repo, cache).execute({
      key: 'react',
      url: 'https://react.dev/v19',
    });
    expect(result.url).toBe('https://react.dev/v19');
    expect(result.invertInDark).toBe(true);
    expect(repo.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('preserves url and invertInDark when an update omits both', async () => {
    const repo: TechnologyRepository = {
      findByKey: vi
        .fn()
        .mockResolvedValue(
          Technology.reconstitute({ ...technologyProps, url: 'https://react.dev' }),
        ),
      list: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    const result = await new UpsertTechnologyUseCase(repo, cache).execute({ key: 'react' });
    expect(result.url).toBe('https://react.dev');
    expect(result.invertInDark).toBe(true);
    expect(repo.save).toHaveBeenCalledOnce();
    expect(cache.invalidateContent).toHaveBeenCalledOnce();
  });

  it('rejects creating a technology without url with a domain error (400, not 500)', async () => {
    const repo: TechnologyRepository = {
      findByKey: vi.fn().mockResolvedValue(null),
      list: vi.fn().mockResolvedValue([]),
      save: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    const cache = fakeInvalidator();
    await expect(
      new UpsertTechnologyUseCase(repo, cache).execute({ key: 'react' }),
    ).rejects.toBeInstanceOf(ContentDomainError);
    expect(repo.save).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });
});

describe('update/delete use cases return 404 domain errors for missing records', () => {
  it('UpdateProjectUseCase throws ContentNotFoundError', async () => {
    const repo = {
      findById: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    } as unknown as ProjectRepository;
    const cache = fakeInvalidator();
    await expect(
      new UpdateProjectUseCase(repo, cache).execute({ id: projectProps.id, title: 'Renamed' }),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });

  it('UpdateJobUseCase throws ContentNotFoundError', async () => {
    const repo = {
      findById: vi.fn().mockResolvedValue(null),
      save: vi.fn(),
    } as unknown as JobRepository;
    const cache = fakeInvalidator();
    await expect(
      new UpdateJobUseCase(repo, cache).execute({ id: jobProps.id, company: 'ACME Corp' }),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });

  it('DeleteProjectUseCase throws ContentNotFoundError without deleting', async () => {
    const repo = {
      findById: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
    } as unknown as ProjectRepository;
    const cache = fakeInvalidator();
    await expect(
      new DeleteProjectUseCase(repo, cache).execute(projectProps.id),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
    expect(repo.delete).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });

  it('DeleteSkillCategoryUseCase throws ContentNotFoundError without deleting', async () => {
    const repo = {
      findByCategory: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
    } as unknown as SkillCategoryRepository;
    const cache = fakeInvalidator();
    await expect(
      new DeleteSkillCategoryUseCase(repo, cache).execute('missing'),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
    expect(repo.delete).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });

  it('DeleteJobUseCase throws ContentNotFoundError without deleting', async () => {
    const repo = {
      findById: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
    } as unknown as JobRepository;
    const cache = fakeInvalidator();
    await expect(new DeleteJobUseCase(repo, cache).execute(jobProps.id)).rejects.toBeInstanceOf(
      ContentNotFoundError,
    );
    expect(repo.delete).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });

  it('DeleteTechnologyUseCase throws ContentNotFoundError without deleting', async () => {
    const repo = {
      findByKey: vi.fn().mockResolvedValue(null),
      delete: vi.fn(),
    } as unknown as TechnologyRepository;
    const cache = fakeInvalidator();
    await expect(
      new DeleteTechnologyUseCase(repo, cache).execute('missing'),
    ).rejects.toBeInstanceOf(ContentNotFoundError);
    expect(repo.delete).not.toHaveBeenCalled();
    expect(cache.invalidateContent).not.toHaveBeenCalled();
  });

  it('delete use cases succeed when the record exists', async () => {
    const projectRepo = {
      findById: vi.fn().mockResolvedValue(Project.reconstitute(projectProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as ProjectRepository;
    const jobRepo = {
      findById: vi.fn().mockResolvedValue(Job.reconstitute(jobProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as JobRepository;
    const skillRepo = {
      findByCategory: vi.fn().mockResolvedValue(SkillCategory.reconstitute(skillProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as SkillCategoryRepository;
    const techRepo = {
      findByKey: vi.fn().mockResolvedValue(Technology.reconstitute(technologyProps)),
      delete: vi.fn().mockResolvedValue(undefined),
    } as unknown as TechnologyRepository;

    await expect(
      new DeleteProjectUseCase(projectRepo, fakeInvalidator()).execute(projectProps.id),
    ).resolves.toBeUndefined();
    await expect(
      new DeleteJobUseCase(jobRepo, fakeInvalidator()).execute(jobProps.id),
    ).resolves.toBeUndefined();
    await expect(
      new DeleteSkillCategoryUseCase(skillRepo, fakeInvalidator()).execute('frontend'),
    ).resolves.toBeUndefined();
    await expect(
      new DeleteTechnologyUseCase(techRepo, fakeInvalidator()).execute('react'),
    ).resolves.toBeUndefined();
  });
});
