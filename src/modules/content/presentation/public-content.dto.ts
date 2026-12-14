import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Swagger-only DTOs for the public read model (epic E1). They mirror the zod
 * schemas in `public-content.schema.ts` but carry no admin-only timestamps.
 * Runtime validation stays in zod; these classes exist because the installed
 * `@nestjs/swagger` cannot derive an OpenAPI schema from a zod `~standard`
 * object without a custom converter.
 */

export class PublicLocalizedTextDto {
  @ApiProperty({ example: 'Hello' })
  en!: string;

  @ApiProperty({ example: 'Привет' })
  ru!: string;
}

export class PublicBilingualTextDto {
  @ApiProperty()
  en!: string;

  @ApiProperty()
  ru!: string;
}

export class PublicBilingualListDto {
  @ApiProperty({ type: [String] })
  en!: string[];

  @ApiProperty({ type: [String] })
  ru!: string[];
}

// ---- About ----
export class PublicAboutDto {
  @ApiProperty()
  fullName!: string;

  @ApiProperty({ type: () => [PublicLocalizedTextDto] })
  descriptions!: PublicLocalizedTextDto[];

  @ApiProperty({ type: Object })
  stats!: Record<string, PublicLocalizedTextDto>;

  @ApiPropertyOptional({ type: Object })
  statLabels?: Record<string, PublicLocalizedTextDto>;

  @ApiPropertyOptional({ type: () => PublicLocalizedTextDto, nullable: true })
  ctaLabel?: PublicLocalizedTextDto | null;

  @ApiPropertyOptional()
  portrait?: string;

  @ApiPropertyOptional({ type: [String] })
  stack?: string[];
}

// ---- Contact ----
export class PublicContactDto {
  @ApiProperty()
  email!: string;

  @ApiProperty({ type: Object })
  texts!: Record<string, PublicLocalizedTextDto>;

  @ApiProperty({ type: Object })
  formTexts!: Record<string, PublicLocalizedTextDto>;

  @ApiProperty({ type: Object })
  socialLinks!: Record<string, { name: string; href: string }>;
}

// ---- Projects ----
export class PublicProjectDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: () => PublicBilingualTextDto })
  description!: PublicBilingualTextDto;

  @ApiProperty({ type: [String] })
  techIcons!: string[];

  @ApiProperty({ type: String, nullable: true })
  link!: string | null;

  @ApiProperty()
  image!: string;

  @ApiPropertyOptional()
  category?: string;

  @ApiPropertyOptional()
  status?: string;

  @ApiProperty()
  featured!: boolean;

  @ApiPropertyOptional({ type: () => PublicBilingualTextDto })
  role?: PublicBilingualTextDto;

  @ApiPropertyOptional({ type: [String] })
  metrics?: string[];

  @ApiPropertyOptional()
  year?: number;
}

// ---- Skills ----
export class PublicSkillTechnologyDto {
  @ApiProperty()
  name!: string;

  @ApiProperty({
    description: 'Safe inline SVG, media key or http(s) URL',
    example: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
  })
  iconSvg!: string;

  @ApiPropertyOptional()
  invertInDark?: boolean;

  @ApiPropertyOptional()
  iconFilter?: string;
}

export class PublicSkillCategoryDto {
  @ApiProperty()
  category!: string;

  @ApiProperty()
  categoryName!: string;

  @ApiProperty({ type: () => [PublicSkillTechnologyDto] })
  technologies!: PublicSkillTechnologyDto[];
}

// ---- Jobs ----
export class PublicJobDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  company!: string;

  @ApiProperty({ type: () => PublicBilingualTextDto })
  position!: PublicBilingualTextDto;

  @ApiProperty()
  period!: string;

  @ApiProperty({ type: String, format: 'date-time' })
  startDate!: string;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  endDate?: string | null;

  @ApiProperty({ type: () => PublicBilingualListDto })
  description!: PublicBilingualListDto;

  @ApiProperty({ type: [String] })
  technologies!: string[];

  @ApiProperty()
  location!: string;

  @ApiProperty()
  current!: boolean;

  @ApiProperty()
  employmentType!: string;

  @ApiProperty()
  level!: string;

  @ApiPropertyOptional()
  companyUrl?: string;

  @ApiProperty()
  featured!: boolean;
}

// ---- Technologies ----
export class PublicTechnologyDto {
  @ApiProperty()
  key!: string;

  @ApiProperty({
    description: 'http(s) URL or media key',
    example: 'https://cdn.example.com/react.svg',
  })
  url!: string;

  @ApiPropertyOptional()
  invertInDark?: boolean;
}

// ---- Site settings ----
export class PublicSiteSettingsDto {
  @ApiProperty({ type: String, nullable: true })
  resumeUrl!: string | null;
}
