import { describe, expect, it, vi } from 'vitest';

import {
  CreateJobUseCase,
  CreateProjectUseCase,
  DryRunContentImporter,
  UpdateJobUseCase,
  UpdateProjectUseCase,
  UpsertAboutUseCase,
  UpsertContactUseCase,
  UpsertSkillCategoryUseCase,
  UpsertTechnologyUseCase,
} from './use-cases';
import type { ContentTransactionRunner } from './ports';
import type {
  AboutRepository,
  ContactRepository,
  JobRepository,
  ProjectRepository,
  SkillCategoryRepository,
  TechnologyRepository,
} from '../domain/ports';

const validAbout = {
  fullName: 'Test User',
  descriptions: [{ en: 'Engineer', ru: 'Инженер' }],
};

const validProject = (title: string) => ({
  title,
  description: { en: 'desc', ru: 'описание' },
  techIcons: [],
  image: '',
  featured: false,
});

const validJob = () => ({
  company: 'ACME',
  position: { en: 'Engineer', ru: 'Инженер' },
  period: '2020 - 2021',
  startDate: '2020-01-01',
  endDate: null,
  description: { en: ['did things'], ru: ['сделал'] },
  technologies: ['Node'],
  location: 'Remote',
  current: false,
  employmentType: 'Full-time',
  level: 'Senior',
  featured: false,
});

interface Fakes {
  importer: DryRunContentImporter;
  runInTransaction: ReturnType<typeof vi.fn>;
  invalidateContent: ReturnType<typeof vi.fn>;
  upsertAbout: { execute: ReturnType<typeof vi.fn> };
  createProject: { execute: ReturnType<typeof vi.fn> };
  createJob: { execute: ReturnType<typeof vi.fn> };
}

function buildImporter(
  overrides: {
    runner?: ContentTransactionRunner;
    existingTechnology?: { key: string; update: ReturnType<typeof vi.fn> };
  } = {},
): Fakes {
  const aboutRepo = {
    get: vi.fn().mockResolvedValue(null),
    save: vi.fn().mockResolvedValue(undefined),
  } as unknown as AboutRepository;
  const contactRepo = {
    get: vi.fn().mockResolvedValue(null),
    save: vi.fn().mockResolvedValue(undefined),
  } as unknown as ContactRepository;
  const projectRepo = {
    findById: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    save: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  } as unknown as ProjectRepository;
  const skillRepo = {
    findByCategory: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    save: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  } as unknown as SkillCategoryRepository;
  const jobRepo = {
    findById: vi.fn().mockResolvedValue(null),
    list: vi.fn().mockResolvedValue([]),
    save: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  } as unknown as JobRepository;
  const technologyRepo = {
    findByKey: vi.fn().mockResolvedValue(overrides.existingTechnology ?? null),
    list: vi.fn().mockResolvedValue([]),
    save: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  } as unknown as TechnologyRepository;

  const runInTransaction = vi.fn(async (work: () => Promise<unknown>) => work());
  const runner = overrides.runner ?? ({ runInTransaction } as unknown as ContentTransactionRunner);

  const upsertAbout = { execute: vi.fn().mockResolvedValue(undefined) };
  const createProject = { execute: vi.fn().mockResolvedValue(undefined) };
  const createJob = { execute: vi.fn().mockResolvedValue(undefined) };

  const invalidateContent = vi.fn();
  const cache = { invalidateContent };

  const importer = new DryRunContentImporter(
    aboutRepo,
    contactRepo,
    projectRepo,
    skillRepo,
    jobRepo,
    technologyRepo,
    upsertAbout as unknown as UpsertAboutUseCase,
    { execute: vi.fn() } as unknown as UpsertContactUseCase,
    createProject as unknown as CreateProjectUseCase,
    { execute: vi.fn() } as unknown as UpdateProjectUseCase,
    { execute: vi.fn() } as unknown as UpsertSkillCategoryUseCase,
    createJob as unknown as CreateJobUseCase,
    { execute: vi.fn() } as unknown as UpdateJobUseCase,
    { execute: vi.fn() } as unknown as UpsertTechnologyUseCase,
    runner,
    cache,
  );

  return { importer, runInTransaction, invalidateContent, upsertAbout, createProject, createJob };
}

describe('DryRunContentImporter transaction runner', () => {
  it('runs apply work through the transaction runner exactly once when dryRun is false', async () => {
    const { importer, runInTransaction, upsertAbout } = buildImporter();
    await importer.execute({ dump: { about: validAbout }, dryRun: false });
    expect(runInTransaction).toHaveBeenCalledOnce();
    expect(upsertAbout.execute).toHaveBeenCalledOnce();
  });

  it('runs a multi-item batch inside a single transaction call', async () => {
    let inside = false;
    const invokedInside: string[] = [];
    const runInTransaction = vi.fn(async (work: () => Promise<unknown>) => {
      inside = true;
      try {
        return await work();
      } finally {
        inside = false;
      }
    });

    const { importer, upsertAbout, createProject, createJob } = buildImporter({
      runner: { runInTransaction } as unknown as ContentTransactionRunner,
    });

    const record = (label: string) => (): void => {
      if (inside) invokedInside.push(label);
    };
    upsertAbout.execute.mockImplementation(record('about'));
    createProject.execute.mockImplementation(record('projects'));
    createJob.execute.mockImplementation(record('jobs'));

    const result = await importer.execute({
      dump: {
        about: validAbout,
        projects: [validProject('One'), validProject('Two')],
        jobs: [validJob()],
      },
      dryRun: false,
    });

    expect(result.applied).toBe(true);
    expect(result.counts.total).toBe(4);
    expect(runInTransaction).toHaveBeenCalledOnce();
    expect(upsertAbout.execute).toHaveBeenCalledOnce();
    expect(createProject.execute).toHaveBeenCalledTimes(2);
    expect(createJob.execute).toHaveBeenCalledOnce();
    expect(invokedInside).toEqual(['about', 'projects', 'projects', 'jobs']);
  });

  it('does not invoke the transaction runner when dryRun is true', async () => {
    const { importer, runInTransaction, upsertAbout } = buildImporter();
    await importer.execute({ dump: { about: validAbout }, dryRun: true });
    expect(runInTransaction).not.toHaveBeenCalled();
    expect(upsertAbout.execute).not.toHaveBeenCalled();
  });

  it('maps a rejecting runner to an (apply) error with applied false', async () => {
    const runner = {
      runInTransaction: vi.fn().mockRejectedValue(new Error('tx failed')),
    } as unknown as ContentTransactionRunner;
    const { importer } = buildImporter({ runner });
    const result = await importer.execute({ dump: { about: validAbout }, dryRun: false });
    expect(result.applied).toBe(false);
    expect(result.errors).toEqual([{ path: '(apply)', message: 'tx failed' }]);
  });

  it('reports applied items on success', async () => {
    const { importer } = buildImporter();
    const result = await importer.execute({ dump: { about: validAbout }, dryRun: false });
    expect(result.applied).toBe(true);
    expect(result.dryRun).toBe(false);
    expect(result.counts.about).toBe(1);
    expect(result.newCounts.about).toBe(1);
    expect(result.new).toBe(1);
  });

  it('does not invalidate the content cache on a dry run', async () => {
    const { importer, invalidateContent } = buildImporter();
    const result = await importer.execute({ dump: { about: validAbout }, dryRun: true });
    expect(result.dryRun).toBe(true);
    expect(invalidateContent).not.toHaveBeenCalled();
  });

  it('does not invalidate the content cache when the payload fails validation', async () => {
    const { importer, invalidateContent } = buildImporter();
    const result = await importer.execute({ dump: { about: { fullName: 42 } }, dryRun: false });
    expect(result.applied).toBe(false);
    expect(result.errorCount).toBeGreaterThan(0);
    expect(invalidateContent).not.toHaveBeenCalled();
  });

  it('invalidates the content cache once after the transaction commits', async () => {
    const events: string[] = [];
    const runInTransaction = vi.fn(async (work: () => Promise<unknown>) => {
      const value = await work();
      events.push('commit');
      return value;
    });
    const { importer, invalidateContent } = buildImporter({
      runner: { runInTransaction } as unknown as ContentTransactionRunner,
    });
    invalidateContent.mockImplementation(() => {
      events.push('invalidate');
    });

    const result = await importer.execute({
      dump: { about: validAbout, projects: [validProject('One')] },
      dryRun: false,
    });

    expect(result.applied).toBe(true);
    expect(invalidateContent).toHaveBeenCalledOnce();
    expect(events).toEqual(['commit', 'invalidate']);
  });

  it('does not invalidate the content cache when the transaction fails', async () => {
    const runner = {
      runInTransaction: vi.fn().mockRejectedValue(new Error('tx failed')),
    } as unknown as ContentTransactionRunner;
    const { importer, invalidateContent } = buildImporter({ runner });
    const result = await importer.execute({ dump: { about: validAbout }, dryRun: false });
    expect(result.applied).toBe(false);
    expect(invalidateContent).not.toHaveBeenCalled();
  });
});

describe('DryRunContentImporter technology update validation', () => {
  const validTechnology = { key: 'node', url: 'https://example.com/node.svg' };

  it('reports a throwing existing technology update on dry run without writing', async () => {
    const existingTechnology = {
      key: 'node',
      update: vi.fn().mockImplementation(() => {
        throw new Error('Technology.update failed');
      }),
    };
    const { importer, runInTransaction, invalidateContent } = buildImporter({
      existingTechnology,
    });

    const result = await importer.execute({
      dump: { technologies: [validTechnology] },
      dryRun: true,
    });

    expect(existingTechnology.update).toHaveBeenCalledOnce();
    expect(result.dryRun).toBe(true);
    expect(result.willWrite).toBe(false);
    expect(result.applied).toBe(false);
    expect(result.updatedCounts.technologies).toBe(1);
    expect(result.updatedIds.technologies).toEqual(['node']);
    expect(result.diff).toContain('Technology: update node');
    expect(result.errors).toEqual([
      { path: 'technologies[0]', message: 'Technology.update failed' },
    ]);
    expect(result.errorCount).toBe(1);
    expect(runInTransaction).not.toHaveBeenCalled();
    expect(invalidateContent).not.toHaveBeenCalled();
  });

  it('validates a successful existing technology update on dry run without writes', async () => {
    const existingTechnology = { key: 'node', update: vi.fn() };
    const { importer, runInTransaction, invalidateContent } = buildImporter({
      existingTechnology,
    });

    const result = await importer.execute({
      dump: { technologies: [validTechnology] },
      dryRun: true,
    });

    expect(existingTechnology.update).toHaveBeenCalledOnce();
    expect(result.dryRun).toBe(true);
    expect(result.willWrite).toBe(false);
    expect(result.applied).toBe(false);
    expect(result.updatedCounts.technologies).toBe(1);
    expect(result.diff).toContain('Technology: update node');
    expect(result.errors).toEqual([]);
    expect(result.errorCount).toBe(0);
    expect(runInTransaction).not.toHaveBeenCalled();
    expect(invalidateContent).not.toHaveBeenCalled();
  });
});
