import { describe, expect, it } from 'vitest';

import type {
  AboutContentProps,
  ContactContentProps,
  JobProps,
  ProjectProps,
  SiteSettingsProps,
  SkillCategoryProps,
  TechnologyProps,
} from '../domain/aggregates';
import { LocalizedText } from '../domain/localized-text';
import {
  mapAbout,
  mapContact,
  mapJob,
  mapProject,
  mapSiteSettings,
  mapSkillCategory,
  mapTechnology,
} from './public-content.mapper';
import {
  publicAboutSchema,
  publicContactSchema,
  publicJobSchema,
  publicProjectSchema,
  publicSiteSettingsSchema,
  publicSkillCategorySchema,
  publicTechnologySchema,
} from './public-content.schema';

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
  link: null,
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
  technologies: [{ name: 'React', iconSvg: '<svg></svg>', invertInDark: true }],
  updatedAt: new Date('2024-01-05T00:00:00.000Z'),
};

const jobProps: JobProps = {
  id: '33333333-3333-4333-8333-333333333333',
  company: 'ACME',
  position: { en: 'Engineer', ru: 'Инженер' },
  period: '2020 - 2024',
  startDate: new Date('2020-01-01T00:00:00.000Z'),
  endDate: null,
  description: { en: ['Built things'], ru: ['Строил вещи'] },
  technologies: ['typescript'],
  location: 'Remote',
  current: true,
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
  resumeUrl: null,
  createdAt: new Date('2024-01-09T00:00:00.000Z'),
  updatedAt: new Date('2024-01-10T00:00:00.000Z'),
};

describe('public content mappers', () => {
  it('produces documents that parse against their public schema', () => {
    expect(() => publicAboutSchema.parse(mapAbout(aboutProps))).not.toThrow();
    expect(() => publicContactSchema.parse(mapContact(contactProps))).not.toThrow();
    expect(() => publicProjectSchema.parse(mapProject(projectProps))).not.toThrow();
    expect(() => publicSkillCategorySchema.parse(mapSkillCategory(skillProps))).not.toThrow();
    expect(() => publicJobSchema.parse(mapJob(jobProps))).not.toThrow();
    expect(() => publicTechnologySchema.parse(mapTechnology(technologyProps))).not.toThrow();
    expect(() => publicSiteSettingsSchema.parse(mapSiteSettings(siteSettingsProps))).not.toThrow();
  });

  it('never carries aggregate internals or timestamps', () => {
    const outputs = [
      mapAbout(aboutProps),
      mapContact(contactProps),
      mapProject(projectProps),
      mapSkillCategory(skillProps),
      mapJob(jobProps),
      mapTechnology(technologyProps),
      mapSiteSettings(siteSettingsProps),
    ];
    for (const output of outputs) {
      const json = JSON.stringify(output);
      expect(json).not.toContain('"props"');
      expect(json).not.toContain('updatedAt');
      expect(json).not.toContain('expectedUpdatedAt');
      expect(Object.prototype.hasOwnProperty.call(output, 'props')).toBe(false);
    }
  });

  it('omits conditional keys when the domain value is undefined', () => {
    const aboutWithoutStack = mapAbout({ ...aboutProps, stack: undefined });
    expect('stack' in aboutWithoutStack).toBe(false);

    const projectWithoutOptionals = mapProject({
      ...projectProps,
      category: undefined,
      status: undefined,
      role: undefined,
      metrics: undefined,
      year: undefined,
    });
    expect('category' in projectWithoutOptionals).toBe(false);
    expect('status' in projectWithoutOptionals).toBe(false);
    expect('role' in projectWithoutOptionals).toBe(false);
    expect('metrics' in projectWithoutOptionals).toBe(false);
    expect('year' in projectWithoutOptionals).toBe(false);

    const technologyWithoutFlag = mapTechnology({ ...technologyProps, invertInDark: undefined });
    expect('invertInDark' in technologyWithoutFlag).toBe(false);
  });

  it('formats job dates as ISO strings', () => {
    const output = mapJob(jobProps);
    expect(output.startDate).toBe('2020-01-01T00:00:00.000Z');
    expect(output.endDate).toBeNull();
  });

  it('omits admin-only SkillTechnology fields (techKey, invertInDarkOverride) from public skills', () => {
    const output = mapSkillCategory({
      ...skillProps,
      technologies: [
        {
          name: 'React',
          iconSvg: '<svg></svg>',
          techKey: 'react',
          invertInDarkOverride: true,
        },
      ],
    });
    expect(output.technologies[0]).toEqual({ name: 'React', iconSvg: '<svg></svg>' });
    expect(JSON.stringify(output)).not.toContain('techKey');
    expect(JSON.stringify(output)).not.toContain('invertInDarkOverride');
  });

  it('accepts a media-key url/iconSvg in the public read model (E1.1)', () => {
    const mediaKey = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c.svg';
    const technology = mapTechnology({ ...technologyProps, url: mediaKey });
    expect(() => publicTechnologySchema.parse(technology)).not.toThrow();
    expect(technology.url).toBe(mediaKey);
    expect(Object.prototype.hasOwnProperty.call(technology, 'props')).toBe(false);
    expect(JSON.stringify(technology)).not.toContain('updatedAt');

    const skill = mapSkillCategory({
      ...skillProps,
      technologies: [{ name: 'React', iconSvg: mediaKey }],
    });
    expect(() => publicSkillCategorySchema.parse(skill)).not.toThrow();
    expect(skill.technologies[0].iconSvg).toBe(mediaKey);
    expect(Object.prototype.hasOwnProperty.call(skill.technologies[0], 'props')).toBe(false);
    expect(JSON.stringify(skill)).not.toContain('updatedAt');
  });
});
