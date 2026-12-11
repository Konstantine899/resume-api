import { z } from 'zod';

/**
 * Public read-model contracts (epic E1). These schemas describe exactly what
 * the unauthenticated `/public/*` endpoints return. They are strict objects:
 * an extra key (for example an admin-only `updatedAt`) is rejected. Runtime
 * validation uses these schemas; Swagger uses the DTO classes in
 * `public-content.dto.ts` because the installed `@nestjs/swagger` cannot derive
 * an OpenAPI schema from a zod `~standard` object without a custom converter.
 */

const isoDateTimeSchema = z.string().datetime();

export const publicLocalizedTextSchema = z.strictObject({
  en: z.string(),
  ru: z.string(),
});
export type PublicLocalizedText = z.infer<typeof publicLocalizedTextSchema>;

const localizedRecordSchema = z.record(z.string(), publicLocalizedTextSchema);

export const publicSocialLinkSchema = z.strictObject({
  name: z.string(),
  href: z.string(),
});
export type PublicSocialLink = z.infer<typeof publicSocialLinkSchema>;

const socialLinksSchema = z.record(z.string(), publicSocialLinkSchema);

const bilingualTextSchema = z.strictObject({
  en: z.string(),
  ru: z.string(),
});

const bilingualListSchema = z.strictObject({
  en: z.array(z.string()),
  ru: z.array(z.string()),
});

// ---- About ----
export const publicAboutSchema = z.strictObject({
  fullName: z.string(),
  descriptions: z.array(publicLocalizedTextSchema),
  stats: localizedRecordSchema,
  statLabels: localizedRecordSchema.optional(),
  ctaLabel: publicLocalizedTextSchema.nullable(),
  portrait: z.string().optional(),
  stack: z.array(z.string()).optional(),
});
export type PublicAbout = z.infer<typeof publicAboutSchema>;

// ---- Contact ----
export const publicContactSchema = z.strictObject({
  email: z.string(),
  texts: localizedRecordSchema,
  formTexts: localizedRecordSchema,
  socialLinks: socialLinksSchema,
});
export type PublicContact = z.infer<typeof publicContactSchema>;

// ---- Projects ----
export const publicProjectSchema = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  description: bilingualTextSchema,
  techIcons: z.array(z.string()),
  link: z.string().nullable(),
  image: z.string(),
  category: z.string().optional(),
  status: z.string().optional(),
  featured: z.boolean(),
  role: bilingualTextSchema.optional(),
  metrics: z.array(z.string()).optional(),
  year: z.number().int().optional(),
});
export type PublicProject = z.infer<typeof publicProjectSchema>;

export const publicProjectsSchema = z.array(publicProjectSchema);
export type PublicProjects = z.infer<typeof publicProjectsSchema>;

// ---- Skills ----
export const publicSkillTechnologySchema = z.strictObject({
  name: z.string(),
  iconSvg: z.string(),
  invertInDark: z.boolean().optional(),
  iconFilter: z.string().optional(),
});
export type PublicSkillTechnology = z.infer<typeof publicSkillTechnologySchema>;

export const publicSkillCategorySchema = z.strictObject({
  category: z.string(),
  categoryName: z.string(),
  technologies: z.array(publicSkillTechnologySchema),
});
export type PublicSkillCategory = z.infer<typeof publicSkillCategorySchema>;

export const publicSkillsSchema = z.array(publicSkillCategorySchema);
export type PublicSkills = z.infer<typeof publicSkillsSchema>;

// ---- Jobs ----
export const publicJobSchema = z.strictObject({
  id: z.uuid(),
  company: z.string(),
  position: bilingualTextSchema,
  period: z.string(),
  startDate: isoDateTimeSchema,
  endDate: isoDateTimeSchema.nullable(),
  description: bilingualListSchema,
  technologies: z.array(z.string()),
  location: z.string(),
  current: z.boolean(),
  employmentType: z.string(),
  level: z.string(),
  companyUrl: z.string().optional(),
  featured: z.boolean(),
});
export type PublicJob = z.infer<typeof publicJobSchema>;

export const publicJobsSchema = z.array(publicJobSchema);
export type PublicJobs = z.infer<typeof publicJobsSchema>;

// ---- Technologies ----
export const publicTechnologySchema = z.strictObject({
  key: z.string(),
  url: z.string(),
  invertInDark: z.boolean().optional(),
});
export type PublicTechnology = z.infer<typeof publicTechnologySchema>;

export const publicTechnologiesSchema = z.array(publicTechnologySchema);
export type PublicTechnologies = z.infer<typeof publicTechnologiesSchema>;

// ---- Site settings ----
export const publicSiteSettingsSchema = z.strictObject({
  resumeUrl: z.string().nullable(),
});
export type PublicSiteSettings = z.infer<typeof publicSiteSettingsSchema>;
