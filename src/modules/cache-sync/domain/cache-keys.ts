/**
 * Cache keys of the seven anonymous read models. The public content
 * controllers use these constants, so the key set lives here and not in a
 * controller.
 */
export const PUBLIC_CONTENT_CACHE_KEYS = {
  about: 'public:about',
  contact: 'public:contact',
  projects: 'public:projects',
  skills: 'public:skills',
  jobs: 'public:jobs',
  technologies: 'public:technologies',
  siteSettings: 'public:site-settings',
} as const;

export type PublicContentCacheKey =
  (typeof PUBLIC_CONTENT_CACHE_KEYS)[keyof typeof PUBLIC_CONTENT_CACHE_KEYS];
