import { describe, expect, it } from 'vitest';

import { AboutContent, ContactContent, Project, SkillCategory, Technology } from './aggregates';
import { ContentDomainError } from './content-domain-error';

const projectInput = {
  title: 'Portfolio',
  description: { en: 'desc', ru: 'опис' },
  techIcons: [],
  link: null,
  image: 'cover.webp',
  featured: false,
};

describe('AboutContent creation and nullable fields', () => {
  it('fills safe defaults for a partial create (empty database)', () => {
    const about = AboutContent.create({ fullName: 'Jane Doe' });
    expect(about.descriptions).toEqual([]);
    expect(about.stats).toEqual({});
    expect(about.statLabels).toBeUndefined();
    expect(about.ctaLabel).toBeNull();
    expect(about.portrait).toBeUndefined();
    expect(about.stack).toBeUndefined();
  });

  it('throws a domain error when fullName is missing or invalid', () => {
    expect(() => AboutContent.create({})).toThrow(ContentDomainError);
    expect(() => AboutContent.create({ fullName: ' J ' })).toThrow(ContentDomainError);
  });

  it('clears portrait when updated with null', () => {
    const about = AboutContent.create({ fullName: 'Jane Doe', portrait: 'portrait.webp' });
    about.update({ portrait: null });
    expect(about.portrait).toBeUndefined();
  });
});

describe('ContactContent creation defaults', () => {
  it('fills safe defaults for a partial create (empty database)', () => {
    const contact = ContactContent.create({ email: 'jane@example.com' });
    expect(contact.email).toBe('jane@example.com');
    expect(contact.texts).toEqual({});
    expect(contact.formTexts).toEqual({});
    expect(contact.socialLinks).toEqual({});
  });

  it('throws a domain error when email is missing', () => {
    expect(() => ContactContent.create({})).toThrow(ContentDomainError);
  });
});

describe('Technology update merges partial input', () => {
  it('preserves invertInDark when it is not supplied', () => {
    const technology = Technology.create({
      key: 'react',
      url: 'https://react.dev',
      invertInDark: true,
    });
    technology.update({ url: 'https://react.dev/v19' });
    expect(technology.url).toBe('https://react.dev/v19');
    expect(technology.invertInDark).toBe(true);
  });

  it('updates invertInDark when supplied and clears it with null', () => {
    const technology = Technology.create({
      key: 'react',
      url: 'https://react.dev',
      invertInDark: true,
    });
    technology.update({ invertInDark: false });
    expect(technology.invertInDark).toBe(false);
    technology.update({ invertInDark: null });
    expect(technology.invertInDark).toBeUndefined();
  });

  it('requires url on create and preserves url when an update omits it', () => {
    expect(() => Technology.create({ key: 'react' })).toThrow(ContentDomainError);
    expect(() => Technology.create({ key: 'react', url: '' })).toThrow(ContentDomainError);

    const technology = Technology.create({ key: 'react', url: 'https://react.dev' });
    technology.update({ invertInDark: false });
    expect(technology.url).toBe('https://react.dev');
    expect(technology.invertInDark).toBe(false);
  });
});

describe('Project nullable optional fields', () => {
  it('normalizes null category/status/metrics on create', () => {
    const project = Project.create({
      ...projectInput,
      category: null,
      status: null,
      metrics: null,
    });
    expect(project.category).toBeUndefined();
    expect(project.status).toBeUndefined();
    expect(project.metrics).toBeUndefined();
  });

  it('clears category/status/metrics when updated with null', () => {
    const project = Project.create({
      ...projectInput,
      category: 'web',
      status: 'live',
      metrics: ['1k users'],
    });
    project.update({ category: null, status: null, metrics: null });
    expect(project.category).toBeUndefined();
    expect(project.status).toBeUndefined();
    expect(project.metrics).toBeUndefined();
  });
});

describe('SkillTechnology optional fields', () => {
  it('preserves techKey and invertInDarkOverride', () => {
    const category = SkillCategory.create({
      category: 'frontend',
      categoryName: 'Frontend',
      technologies: [
        {
          name: 'React',
          iconSvg: '<svg></svg>',
          techKey: 'react',
          invertInDarkOverride: true,
        },
      ],
    });
    expect(category.technologies[0]).toMatchObject({
      name: 'React',
      techKey: 'react',
      invertInDarkOverride: true,
    });
  });
});
