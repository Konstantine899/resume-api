import { z } from 'zod';
import { isBaseMediaKey } from '../../media/domain/media-key';
import { isHttpUrl, isSafeSkillIcon } from '../domain/skill-icon';

// ---- Shared primitives ----
export const localizedTextSchema = z
  .object({
    en: z.string().trim().min(1).max(600),
    ru: z.string().trim().min(1).max(600),
  })
  .strict();

const nonEmpty_trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);

export const localRecord = <T extends z.ZodTypeAny>(schema: T) =>
  z.record(z.string().trim().min(1).max(48), schema);

// ---- About ----
export const aboutUpsertSchema = z
  .object({
    fullName: nonEmpty_trimmed(2, 80).optional(),
    descriptions: z.array(localizedTextSchema).min(1).max(60).optional(),
    stats: z.record(z.string().trim().min(1).max(48), localizedTextSchema).optional(),
    statLabels: z.record(z.string().trim().min(1).max(48), localizedTextSchema).optional(),
    ctaLabel: localizedTextSchema.nullable().optional(),
    portrait: z.string().trim().min(1).max(260).nullable().optional(),
    stack: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(40)
          .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'stack key slug'),
      )
      .max(20)
      .optional(),
    expectedUpdatedAt: z.string().datetime().optional(),
  })
  .strict();

// ---- Contact ----
/**
 * Allows only absolute, scheme-qualified links: `http:`, `https:`, `mailto:`
 * and `tel:` (case-insensitive). Rejects `javascript:`/`data:`/`ftp:` and
 * relative or protocol-relative values (`/x`, `//evil.example`), which would
 * otherwise be resolved against the site origin by the browser.
 */
const ALLOWED_HREF_SCHEME = /^(?:https?|mailto|tel):/i;

export function isSafeHref(value: string): boolean {
  return ALLOWED_HREF_SCHEME.test(value);
}

const socialLinkSchema = z
  .object({
    name: nonEmpty_trimmed(1, 48),
    href: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .refine(isSafeHref, 'href must be an http(s), mailto or tel URL'),
  })
  .strict();

/**
 * A URL stored through the admin API and later rendered as a link. It uses the
 * same scheme gate as `socialLinks[].href`: only absolute http(s), mailto and
 * tel URLs are allowed; relative and protocol-relative values are rejected.
 */
const safeUrlSchema = (field: string) =>
  z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .refine(isSafeHref, `${field} must be an http(s), mailto or tel URL`);

export const contactUpsertSchema = z
  .object({
    email: z.string().trim().email().optional(),
    texts: z.record(nonEmpty_trimmed(1, 64), localizedTextSchema).optional(),
    formTexts: z.record(nonEmpty_trimmed(1, 64), localizedTextSchema).optional(),
    socialLinks: z.record(nonEmpty_trimmed(1, 48), socialLinkSchema).optional(),
  })
  .strict();

// ---- Projects ----
export const projectCreateSchema = z
  .object({
    title: nonEmpty_trimmed(2, 100),
    description: z.object({ en: z.string().trim().max(600), ru: z.string().trim().max(600) }),
    techIcons: z.array(z.string().trim().min(1).max(40)).max(20),
    link: safeUrlSchema('link').nullable().optional(),
    image: z.string().trim().min(1).max(260),
    category: z.string().trim().max(48).nullable().optional(),
    status: z.string().trim().max(48).nullable().optional(),
    featured: z.boolean().default(false),
    role: z.object({ en: z.string().trim().max(200), ru: z.string().trim().max(200) }).optional(),
    metrics: z.array(z.string().trim().max(40)).max(10).nullable().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
  })
  .strict();

export const projectUpdateSchema = z
  .object({
    title: nonEmpty_trimmed(2, 100).optional(),
    description: z
      .object({ en: z.string().trim().max(600), ru: z.string().trim().max(600) })
      .optional(),
    techIcons: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    link: safeUrlSchema('link').nullable().optional(),
    image: z.string().trim().min(1).max(260).optional(),
    category: z.string().trim().max(48).nullable().optional(),
    status: z.string().trim().max(48).nullable().optional(),
    featured: z.boolean().optional(),
    role: z
      .object({ en: z.string().trim().max(200), ru: z.string().trim().max(200) })
      .nullable()
      .optional(),
    metrics: z.array(z.string().trim().max(40)).max(10).nullable().optional(),
    year: z.number().int().min(2000).max(2100).optional(),
  })
  .strict();

// ---- Skills / Technology ----
const techSchema = z.object({
  name: nonEmpty_trimmed(1, 48),
  iconSvg: z
    .string()
    .trim()
    .min(1)
    .refine(isSafeSkillIcon, 'Skill iconSvg must be a safe SVG, media key or http(s) URL'),
  invertInDark: z.boolean().optional(),
  iconFilter: z.string().trim().max(120).optional(),
  techKey: z
    .string()
    .trim()
    .min(1)
    .max(48)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'techKey slug')
    .optional(),
  invertInDarkOverride: z.boolean().optional(),
});

export const skillCategoryUpsertSchema = z
  .object({
    category: nonEmpty_trimmed(1, 48),
    categoryName: nonEmpty_trimmed(3, 50),
    technologies: z.array(techSchema).min(0).max(80),
  })
  .strict();

export const technologyUpsertSchema = z
  .object({
    key: nonEmpty_trimmed(1, 48).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'technology key slug'),
    // Optional on update: when omitted the existing URL is kept. A create
    // without `url` is rejected by the domain (`Technology.create`).
    url: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .refine((v) => isHttpUrl(v) || isBaseMediaKey(v), 'url must be an http(s) URL or a media key')
      .optional(),
    invertInDark: z.boolean().optional(),
  })
  .strict();

// ---- Jobs ----
export const jobCreateSchema = z
  .object({
    company: nonEmpty_trimmed(2, 80),
    position: z.object({
      en: z.string().trim().min(3).max(200),
      ru: z.string().trim().min(3).max(200),
    }),
    period: nonEmpty_trimmed(1, 64),
    startDate: z.coerce.date(),
    endDate: z.coerce.date().nullable().optional(),
    description: z.object({
      en: z.array(z.string().trim().max(400)).max(50),
      ru: z.array(z.string().trim().max(400)).max(50),
    }),
    technologies: z.array(z.string().trim().min(1).max(48)).max(40).default([]),
    location: nonEmpty_trimmed(1, 80),
    current: z.boolean().default(false),
    employmentType: nonEmpty_trimmed(1, 48),
    level: nonEmpty_trimmed(1, 48),
    companyUrl: safeUrlSchema('companyUrl').optional(),
    featured: z.boolean().default(false),
  })
  .strict();

export const jobUpdateSchema = z
  .object({
    company: nonEmpty_trimmed(2, 80).optional(),
    position: z
      .object({ en: z.string().trim().min(3).max(200), ru: z.string().trim().min(3).max(200) })
      .optional(),
    period: nonEmpty_trimmed(1, 64).optional(),
    startDate: z.coerce.date().optional(),
    endDate: z.coerce.date().nullable().optional(),
    description: z
      .object({
        en: z.array(z.string().trim().max(400)).max(50),
        ru: z.array(z.string().trim().max(400)).max(50),
      })
      .optional(),
    technologies: z.array(z.string().trim().min(1).max(48)).max(40).optional(),
    location: nonEmpty_trimmed(1, 80).optional(),
    current: z.boolean().optional(),
    employmentType: nonEmpty_trimmed(1, 48).optional(),
    level: nonEmpty_trimmed(1, 48).optional(),
    companyUrl: safeUrlSchema('companyUrl').optional().nullable(),
    featured: z.boolean().optional(),
  })
  .strict();

// ---- Site settings ----
export const siteSettingsUpsertSchema = z
  .object({
    resumeUrl: z
      .string()
      .trim()
      .url()
      .refine((v) => v.startsWith('https://'), { message: 'resumeUrl must use https' })
      .nullable()
      .optional(),
  })
  .strict();
