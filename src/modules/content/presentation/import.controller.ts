import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';

import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { RolesGuard } from '../../auth/presentation/roles.guard';
import { DryRunContentImporter } from '../application/use-cases';
import { ContentImportReportDto } from './import.dto';

export const contentImportBodySchema = z
  .object({
    dump: z.unknown(),
    dryRun: z.boolean().default(true),
  })
  .strict();

@ApiTags('content')
@Controller('content')
export class ContentImportController {
  constructor(private readonly importer: DryRunContentImporter) {}

  @Post('import')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @ApiOperation({
    summary: 'Import a content dump (admin only)',
    description:
      'Body is `{ dump, dryRun? }` (strict top-level); `dryRun` defaults to true and previews the report without writing. Dump validation errors are returned in the 200 report (`validationErrors`), not as 400.',
  })
  @ApiResponse({ status: 200, type: ContentImportReportDto })
  @ApiResponse({ status: 400, description: 'Invalid body (RFC 7807)' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Not an admin' })
  async importContent(@Body() body: unknown): Promise<unknown> {
    const parsed = contentImportBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        tag: 'content.import.validation',
        message: parsed.error.message,
      });
    }
    return this.importer.execute({
      dump: parsed.data.dump,
      dryRun: parsed.data.dryRun,
    });
  }
}
