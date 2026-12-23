import { describe, expect, it } from 'vitest';

import {
  aboutUpsertSchema,
  contactUpsertSchema,
  isSafeHref,
  jobCreateSchema,
  jobUpdateSchema,
  projectCreateSchema,
  projectUpdateSchema,
  skillCategoryUpsertSchema,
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

/**
 * Stored URL fields. `project/job` URLs borrow the `socialLinks[].href` scheme
 * gate; since E1.1 `technology.url` has its own http(s)-or-base-media-key gate
 * (covered separately below).
 */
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

// ---- E1.1: widened admin inputs ----
const MEDIA_UUID = '2f1c9a7e-4b3d-4c8f-9a1b-7d6e5f4a3b2c';
const BASE_SVG_KEY = `${MEDIA_UUID}.svg`;
const BASE_WEBP_KEY = `${MEDIA_UUID}.webp`;
const VARIANT_KEY = `${MEDIA_UUID}-320.webp`;

function parseTechnologyUrl(url: string): ParseResult {
  return technologyUpsertSchema.safeParse({ key: 'react', url });
}

function parseSkillIcon(iconSvg: string): ParseResult {
  return skillCategoryUpsertSchema.safeParse({
    category: 'frontend',
    categoryName: 'Frontend',
    technologies: [{ name: 'React', iconSvg }],
  });
}

describe('technologyUpsertSchema.url (http(s) URL or base media key)', () => {
  it.each([
    ['https://example.com/icon.svg', 'https URL'],
    [BASE_SVG_KEY, 'base svg key'],
    [BASE_WEBP_KEY, 'base webp key'],
  ])('accepts %s (%s)', (url) => {
    expect(parseTechnologyUrl(url).success).toBe(true);
  });

  it.each([
    ['javascript:alert(1)', 'javascript scheme'],
    ['data:text/html,<script>alert(1)</script>', 'data scheme'],
    ['ftp://example.com/file', 'ftp scheme'],
    ['//evil.example/icon.svg', 'protocol-relative'],
    ['/images/icon.svg', 'absolute-path relative'],
    ['https://', 'http(s) with no host'],
    [VARIANT_KEY, 'variant key'],
    ['mailto:a@b.c', 'mailto'],
    ['tel:+12025550100', 'tel'],
  ])('rejects %s (%s)', (url) => {
    expect(parseTechnologyUrl(url).success).toBe(false);
  });

  it('rejects a 2049-char http(s) URL that exceeds .max', () => {
    const longUrl = 'https://example.com/' + 'a'.repeat(2049 - 'https://example.com/'.length);
    expect(longUrl.length).toBe(2049);
    expect(parseTechnologyUrl(longUrl).success).toBe(false);
  });

  it('rejects unknown keys via .strict()', () => {
    expect(
      technologyUpsertSchema.safeParse({
        key: 'react',
        url: 'https://example.com/icon.svg',
        name: 'React',
      }).success,
    ).toBe(false);
  });

  it('treats url as optional in the request schema (domain enforces it on create)', () => {
    expect(technologyUpsertSchema.safeParse({ key: 'react' }).success).toBe(true);
    expect(
      technologyUpsertSchema.safeParse({ key: 'react', url: 'javascript:alert(1)' }).success,
    ).toBe(false);
  });

  it('trims surrounding whitespace before validating', () => {
    expect(parseTechnologyUrl(`  ${BASE_SVG_KEY}  `).success).toBe(true);
    expect(parseTechnologyUrl('  https://example.com/icon.svg  ').success).toBe(true);
  });
});

describe('skillCategoryUpsertSchema.technologies[].iconSvg', () => {
  it.each([
    ['<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'inline svg'],
    [BASE_SVG_KEY, 'base media key'],
    ['https://example.com/icon.svg', 'https URL'],
  ])('accepts %s (%s)', (iconSvg) => {
    expect(parseSkillIcon(iconSvg).success).toBe(true);
  });

  it.each([
    ['<svg><script>alert(1)</script></svg>', 'script svg'],
    ['javascript:alert(1)', 'javascript scheme'],
    ['data:text/html,<script>alert(1)</script>', 'data scheme'],
    ['//evil.example/icon.svg', 'protocol-relative'],
    ['/icons/react.svg', 'absolute-path relative'],
    ['ftp://example.com/file', 'ftp scheme'],
    ['mailto:a@b.c', 'mailto'],
    ['tel:+12025550100', 'tel'],
    [VARIANT_KEY, 'variant key'],
  ])('rejects %s (%s)', (iconSvg) => {
    expect(parseSkillIcon(iconSvg).success).toBe(false);
  });
});

describe('regression: project/job/social link rules are unchanged', () => {
  it('rejects javascript:, data: and protocol-relative for link fields', () => {
    expect(
      projectCreateSchema.safeParse({ ...projectInput, link: 'javascript:alert(1)' }).success,
    ).toBe(false);
    expect(
      projectCreateSchema.safeParse({ ...projectInput, link: 'data:text/html,x' }).success,
    ).toBe(false);
    expect(projectCreateSchema.safeParse({ ...projectInput, link: '//evil.example' }).success).toBe(
      false,
    );
    expect(
      jobCreateSchema.safeParse({ ...jobInput, companyUrl: 'javascript:alert(1)' }).success,
    ).toBe(false);
    expect(jobCreateSchema.safeParse({ ...jobInput, companyUrl: 'data:text/html,x' }).success).toBe(
      false,
    );
    expect(jobCreateSchema.safeParse({ ...jobInput, companyUrl: '//evil.example' }).success).toBe(
      false,
    );
    expect(parseHref('javascript:alert(1)').success).toBe(false);
    expect(parseHref('data:text/html,x').success).toBe(false);
    expect(parseHref('//evil.example').success).toBe(false);
  });
});

describe('PUT /contact body stays flat (no {v, content} envelope)', () => {
  it('rejects an envelope body via .strict()', () => {
    expect(
      contactUpsertSchema.safeParse({
        v: 1,
        content: { email: 'jane@example.com' },
      }).success,
    ).toBe(false);
  });

  it('rejects any unknown top-level property', () => {
    expect(contactUpsertSchema.safeParse({ email: 'jane@example.com', extra: true }).success).toBe(
      false,
    );
  });
});

describe('nullable optional fields', () => {
  it.each([null, 'web'])('projectCreateSchema accepts category=%s', (category) => {
    expect(projectCreateSchema.safeParse({ ...projectInput, category }).success).toBe(true);
  });

  it('projectCreateSchema accepts nullable status and metrics', () => {
    expect(
      projectCreateSchema.safeParse({ ...projectInput, status: null, metrics: null }).success,
    ).toBe(true);
  });

  it('projectUpdateSchema accepts nullable category/status/metrics', () => {
    expect(
      projectUpdateSchema.safeParse({ category: null, status: null, metrics: null }).success,
    ).toBe(true);
  });

  it('aboutUpsertSchema accepts portrait: null', () => {
    expect(aboutUpsertSchema.safeParse({ portrait: null }).success).toBe(true);
  });
});

describe('skill technology optional fields', () => {
  const base = {
    category: 'frontend',
    categoryName: 'Frontend',
  };

  it('accepts techKey and invertInDarkOverride', () => {
    const parsed = skillCategoryUpsertSchema.safeParse({
      ...base,
      technologies: [
        {
          name: 'React',
          iconSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
          techKey: 'react',
          invertInDarkOverride: true,
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.technologies[0]).toMatchObject({
        techKey: 'react',
        invertInDarkOverride: true,
      });
    }
  });

  it('rejects an invalid techKey slug', () => {
    expect(
      skillCategoryUpsertSchema.safeParse({
        ...base,
        technologies: [
          {
            name: 'React',
            iconSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
            techKey: 'React JS',
          },
        ],
      }).success,
    ).toBe(false);
  });
});
