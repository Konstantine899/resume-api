import type {
  AboutContentProps,
  ContactContentProps,
  JobProps,
  ProjectProps,
  SiteSettingsProps,
  SkillCategoryProps,
  SkillTechnologyProps,
  TechnologyProps,
} from '../domain/aggregates';
import type {
  PublicAbout,
  PublicContact,
  PublicJob,
  PublicLocalizedText,
  PublicProject,
  PublicSiteSettings,
  PublicSkillCategory,
  PublicSkillTechnology,
  PublicTechnology,
} from './public-content.schema';

/**
 * Pure mappers from domain props to the public read model. Every field is
 * listed explicitly: no spread is used, so an aggregate can never leak its
 * `props` wrapper or an admin-only field (timestamps, ids) into a public
 * response. Optional domain fields are omitted when `undefined`.
 */

function mapLocalized(value: { en: string; ru: string }): PublicLocalizedText {
  return { en: value.en, ru: value.ru };
}

function mapLocalizedRecord(
  record: Record<string, { en: string; ru: string }>,
): Record<string, PublicLocalizedText> {
  const output: Record<string, PublicLocalizedText> = {};
  for (const key of Object.keys(record)) {
    output[key] = mapLocalized(record[key]);
  }
  return output;
}

// ---- About ----
export function mapAbout(props: AboutContentProps): PublicAbout {
  const result: PublicAbout = {
    fullName: props.fullName,
    descriptions: props.descriptions.map((item) => mapLocalized(item)),
    stats: mapLocalizedRecord(props.stats),
    ctaLabel: props.ctaLabel ? mapLocalized(props.ctaLabel) : null,
  };
  if (props.statLabels !== undefined) {
    result.statLabels = mapLocalizedRecord(props.statLabels);
  }
  if (props.portrait !== undefined) {
    result.portrait = props.portrait;
  }
  if (props.stack !== undefined) {
    result.stack = props.stack.map((item) => item);
  }
  return result;
}

// ---- Contact ----
export function mapContact(props: ContactContentProps): PublicContact {
  const socialLinks: Record<string, { name: string; href: string }> = {};
  for (const key of Object.keys(props.socialLinks)) {
    socialLinks[key] = {
      name: props.socialLinks[key].name,
      href: props.socialLinks[key].href,
    };
  }
  return {
    email: props.email,
    texts: mapLocalizedRecord(props.texts),
    formTexts: mapLocalizedRecord(props.formTexts),
    socialLinks,
  };
}

// ---- Projects ----
export function mapProject(props: ProjectProps): PublicProject {
  const result: PublicProject = {
    id: props.id,
    title: props.title,
    description: { en: props.description.en, ru: props.description.ru },
    techIcons: props.techIcons.map((item) => item),
    link: props.link,
    image: props.image,
    featured: props.featured,
  };
  if (props.category !== undefined) {
    result.category = props.category;
  }
  if (props.status !== undefined) {
    result.status = props.status;
  }
  if (props.role !== undefined) {
    result.role = { en: props.role.en, ru: props.role.ru };
  }
  if (props.metrics !== undefined) {
    result.metrics = props.metrics.map((item) => item);
  }
  if (props.year !== undefined) {
    result.year = props.year;
  }
  return result;
}

export function mapProjects(propsList: ProjectProps[]): PublicProject[] {
  return propsList.map((item) => mapProject(item));
}

// ---- Skills ----
function mapSkillTechnology(tech: SkillTechnologyProps): PublicSkillTechnology {
  const result: PublicSkillTechnology = {
    name: tech.name,
    iconSvg: tech.iconSvg,
  };
  if (tech.invertInDark !== undefined) {
    result.invertInDark = tech.invertInDark;
  }
  if (tech.iconFilter !== undefined) {
    result.iconFilter = tech.iconFilter;
  }
  return result;
}

export function mapSkillCategory(props: SkillCategoryProps): PublicSkillCategory {
  return {
    category: props.category,
    categoryName: props.categoryName,
    technologies: props.technologies.map((tech) => mapSkillTechnology(tech)),
  };
}

export function mapSkillCategories(propsList: SkillCategoryProps[]): PublicSkillCategory[] {
  return propsList.map((item) => mapSkillCategory(item));
}

// ---- Jobs ----
export function mapJob(props: JobProps): PublicJob {
  const result: PublicJob = {
    id: props.id,
    company: props.company,
    position: { en: props.position.en, ru: props.position.ru },
    period: props.period,
    startDate: props.startDate.toISOString(),
    endDate: props.endDate === null ? null : props.endDate.toISOString(),
    description: {
      en: props.description.en.map((item) => item),
      ru: props.description.ru.map((item) => item),
    },
    technologies: props.technologies.map((item) => item),
    location: props.location,
    current: props.current,
    employmentType: props.employmentType,
    level: props.level,
    featured: props.featured,
  };
  if (props.companyUrl !== undefined) {
    result.companyUrl = props.companyUrl;
  }
  return result;
}

export function mapJobs(propsList: JobProps[]): PublicJob[] {
  return propsList.map((item) => mapJob(item));
}

// ---- Technologies ----
export function mapTechnology(props: TechnologyProps): PublicTechnology {
  const result: PublicTechnology = {
    key: props.key,
    url: props.url,
  };
  if (props.invertInDark !== undefined) {
    result.invertInDark = props.invertInDark;
  }
  return result;
}

export function mapTechnologies(propsList: TechnologyProps[]): PublicTechnology[] {
  return propsList.map((item) => mapTechnology(item));
}

// ---- Site settings ----
export function mapSiteSettings(props: SiteSettingsProps): PublicSiteSettings {
  return { resumeUrl: props.resumeUrl };
}
