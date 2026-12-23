import { ApiProperty } from '@nestjs/swagger';

/**
 * Swagger-only DTOs for `POST /content/import` (epic E12). They mirror the
 * `DryRunContentImporter` report shape for `/openapi.json`; runtime validation
 * and behaviour stay in zod (`import-schemas.ts`) and the use case. Follows the
 * convention of `public-content.dto.ts` and `messages/presentation/message.dto.ts`.
 */

export class ImportCountBreakdownDto {
  @ApiProperty()
  about!: number;

  @ApiProperty()
  contact!: number;

  @ApiProperty()
  projects!: number;

  @ApiProperty()
  skillCategories!: number;

  @ApiProperty()
  jobs!: number;

  @ApiProperty()
  technologies!: number;

  @ApiProperty()
  total!: number;
}

export class ImportIdListsDto {
  @ApiProperty({ type: [String] })
  projects!: string[];

  @ApiProperty({ type: [String] })
  skillCategories!: string[];

  @ApiProperty({ type: [String] })
  jobs!: string[];

  @ApiProperty({ type: [String] })
  technologies!: string[];
}

export class ImportIssueDto {
  @ApiProperty({ example: 'projects[0].title' })
  path!: string;

  @ApiProperty()
  message!: string;
}

export class ContentImportReportDto {
  @ApiProperty()
  dryRun!: boolean;

  @ApiProperty()
  willWrite!: boolean;

  @ApiProperty()
  applied!: boolean;

  @ApiProperty({ type: () => ImportCountBreakdownDto })
  counts!: ImportCountBreakdownDto;

  @ApiProperty({ type: () => ImportCountBreakdownDto })
  newCounts!: ImportCountBreakdownDto;

  @ApiProperty({ type: () => ImportCountBreakdownDto })
  updatedCounts!: ImportCountBreakdownDto;

  @ApiProperty({ type: () => ImportIdListsDto })
  createdIds!: ImportIdListsDto;

  @ApiProperty({ type: () => ImportIdListsDto })
  updatedIds!: ImportIdListsDto;

  @ApiProperty()
  new!: number;

  @ApiProperty()
  updated!: number;

  @ApiProperty()
  errorCount!: number;

  @ApiProperty({ type: () => [ImportIssueDto] })
  errors!: ImportIssueDto[];

  @ApiProperty({ type: () => [ImportIssueDto] })
  validationErrors!: ImportIssueDto[];

  @ApiProperty({ type: [String] })
  diff!: string[];
}
