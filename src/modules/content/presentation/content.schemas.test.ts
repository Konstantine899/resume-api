import { describe, expect, it } from 'vitest';

import {
  contactUpsertSchema,
  isSafeHref,
  jobCreateSchema,
  jobUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  technologyUpsertSchema,
} from './content.schemas';

function parseHref(href: string) {
  return contactUpsertSchema.safeParse({
    socialLinks: { link: { name: 'Link', href } },
  });
}

describe('social link href scheme validation', () => {
  it.each([
    ['https://example.com', 'https'],
    ['http://example.com/path?q=1#frag', 'http with path/query/fragment'],
    ['HTTPS://EXAMPLE.COM', 'uppercase scheme'],
    ['mailto:jane@example.com', 'mailto'],
    ['tel:+12025550100', 'tel'],
  ])('accepts %s (%s)', (href) => {
    expect(parseHref(href).success).toBe(true);
  });

  it.each([
    ['javascript:alert(1)', 'javascript scheme'],
    ['data:text/html,<script>alert(1)</script>', 'data scheme'],
    ['//evil.example', 'protocol-relative'],
    ['ftp://example.com/file', 'ftp scheme'],
    ['/relative/path', 'absolute-path relative'],
    ['relative/path', 'bare relative'],
    ['', 'empty'],
  ])('rejects %s (%s)', (href) => {
    expect(parseHref(href).success).toBe(false);
  });

  it('trims surrounding whitespace before validating the scheme', () => {
    expect(parseHref('  https://example.com  ').success).toBe(true);
  });

  it('exports the predicate used by the refine', () => {
    expect(isSafeHref('https://example.com')).toBe(true);
    expect(isSafeHref('mailto:a@b.c')).toBe(true);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('//evil.example')).toBe(false);
  });
});

const projectInput = {
  title: 'Project',
  description: { en: 'en', ru: 'ru' },
  techIcons: [],
  image: 'cover.webp',
};

const jobInput = {
  company: 'ACME',
  position: { en: 'Engineer', ru: 'Инженер' },
  period: '2020 - 2024',
  startDate: '2020-01-01T00:00:00.000Z',
  description: { en: [], ru: [] },
  location: 'Remote',
  employmentType: 'Full-time',
  level: 'Senior',
};

type ParseResult = { success: boolean };

/** Each stored URL field borrows the `socialLinks[].href` scheme gate. */
const STORED_URL_CASES: Array<{ name: string; parse: (value: string) => ParseResult }> = [
  {
    name: 'project.link',
    parse: (link) => projectCreateSchema.safeParse({ ...projectInput, link }),
  },
  {
    name: 'projectUpdate.link',
    parse: (link) => projectUpdateSchema.safeParse({ link }),
  },
  {
    name: 'job.companyUrl',
    parse: (companyUrl) => jobCreateSchema.safeParse({ ...jobInput, companyUrl }),
  },
  {
    name: 'jobUpdate.companyUrl',
    parse: (companyUrl) => jobUpdateSchema.safeParse({ companyUrl }),
  },
  {
    name: 'technology.url',
    parse: (url) => technologyUpsertSchema.safeParse({ key: 'react', url }),
  },
];

describe('stored URL scheme validation', () => {
  it.each(STORED_URL_CASES)('accepts an https URL for $name', ({ parse }) => {
    expect(parse('https://example.com').success).toBe(true);
  });

  it.each(STORED_URL_CASES)('rejects a javascript: URL for $name', ({ parse }) => {
    expect(parse('javascript:alert(1)').success).toBe(false);
  });

  it.each(STORED_URL_CASES)(
    'rejects data:, ftp: and protocol-relative URLs for $name',
    ({ parse }) => {
      expect(parse('data:text/html,<script>alert(1)</script>').success).toBe(false);
      expect(parse('ftp://example.com/file').success).toBe(false);
      expect(parse('//evil.example').success).toBe(false);
    },
  );

  it('still allows null or absent optional URL fields', () => {
    expect(projectCreateSchema.safeParse({ ...projectInput, link: null }).success).toBe(true);
    expect(projectUpdateSchema.safeParse({ link: null }).success).toBe(true);
    expect(projectUpdateSchema.safeParse({}).success).toBe(true);
    expect(jobUpdateSchema.safeParse({ companyUrl: null }).success).toBe(true);
  });
});
