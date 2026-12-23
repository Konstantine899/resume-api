import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  publicAboutSchema,
  publicContactSchema,
  publicJobSchema,
  publicProjectSchema,
  publicSiteSettingsSchema,
  publicSkillCategorySchema,
  publicTechnologySchema,
} from './public-content.schema';

const UUID = '11111111-1111-4111-8111-111111111111';

const about = {
  fullName: 'Jane Doe',
  descriptions: [{ en: 'Hello', ru: 'Привет' }],
  stats: { years: { en: '10', ru: '10' } },
  ctaLabel: null,
  stack: ['react'],
};

const contact = {
  email: 'jane@example.com',
  texts: { intro: { en: 'Intro', ru: 'Интро' } },
  formTexts: { name: { en: 'Name', ru: 'Имя' } },
  socialLinks: { github: { name: 'GitHub', href: 'https://github.com/jane' } },
};

const project = {
  id: UUID,
  title: 'Portfolio',
  description: { en: 'A portfolio', ru: 'Портфолио' },
  techIcons: ['react'],
  link: null,
  image: 'portfolio.webp',
  category: 'web',
  status: 'live',
  featured: true,
  role: { en: 'Developer', ru: 'Разработчик' },
  metrics: ['1k users'],
  year: 2024,
};

const skill = {
  category: 'frontend',
  categoryName: 'Frontend',
  technologies: [
    { name: 'React', iconSvg: '<svg></svg>', invertInDark: false, iconFilter: 'invert(1)' },
  ],
};

const job = {
  id: UUID,
  company: 'ACME',
  position: { en: 'Engineer', ru: 'Инженер' },
  period: '2020 - 2024',
  startDate: '2020-01-01T00:00:00.000Z',
  endDate: '2024-01-01T00:00:00.000Z',
  description: { en: ['Built things'], ru: ['Строил вещи'] },
  technologies: ['typescript'],
  location: 'Remote',
  current: false,
  employmentType: 'Full-time',
  level: 'Senior',
  companyUrl: 'https://acme.example.com',
  featured: true,
};

const technology = {
  key: 'react',
  url: 'https://react.dev',
  invertInDark: true,
};

const siteSettings = { resumeUrl: 'https://example.com/resume.pdf' };

describe('public content schemas', () => {
  it('accepts a representative document for every resource', () => {
    expect(publicAboutSchema.safeParse(about).success).toBe(true);
    expect(publicContactSchema.safeParse(contact).success).toBe(true);
    expect(publicProjectSchema.safeParse(project).success).toBe(true);
    expect(publicSkillCategorySchema.safeParse(skill).success).toBe(true);
    expect(publicJobSchema.safeParse(job).success).toBe(true);
    expect(publicTechnologySchema.safeParse(technology).success).toBe(true);
    expect(publicSiteSettingsSchema.safeParse(siteSettings).success).toBe(true);
  });

  it('accepts nullable site settings and an omitted stack', () => {
    expect(publicSiteSettingsSchema.safeParse({ resumeUrl: null }).success).toBe(true);
    const withoutStack: Record<string, unknown> = { ...about };
    delete withoutStack.stack;
    expect(publicAboutSchema.safeParse(withoutStack).success).toBe(true);
  });

  it('rejects an extra admin field (updatedAt) through strictObject', () => {
    const updatedAt = '2024-01-01T00:00:00.000Z';
    expect(publicAboutSchema.safeParse({ ...about, updatedAt }).success).toBe(false);
    expect(publicContactSchema.safeParse({ ...contact, updatedAt }).success).toBe(false);
    expect(publicProjectSchema.safeParse({ ...project, updatedAt }).success).toBe(false);
    expect(publicJobSchema.safeParse({ ...job, updatedAt }).success).toBe(false);
  });

  it('rejects a non-ISO job date', () => {
    expect(publicJobSchema.safeParse({ ...job, startDate: 'not-a-date' }).success).toBe(false);
  });

  it('rejects admin-only techKey/invertInDarkOverride in the public skills schema', () => {
    const withAdminFields = {
      ...skill,
      technologies: [
        {
          ...skill.technologies[0],
          techKey: 'react',
          invertInDarkOverride: true,
        },
      ],
    };
    expect(publicSkillCategorySchema.safeParse(withAdminFields).success).toBe(false);
    expect(
      publicSkillCategorySchema.safeParse({
        ...skill,
        technologies: [{ ...skill.technologies[0], techKey: 'react' }],
      }).success,
    ).toBe(false);
    expect(
      publicSkillCategorySchema.safeParse({
        ...skill,
        technologies: [{ ...skill.technologies[0], invertInDarkOverride: false }],
      }).success,
    ).toBe(false);
  });

  it('can be converted to an OpenAPI 3.0 JSON Schema (zod capability check)', () => {
    const jsonSchema = z.toJSONSchema(publicAboutSchema, { target: 'openapi-3.0' });
    expect(jsonSchema).toBeTypeOf('object');
    expect(jsonSchema).not.toBeNull();
  });
});
