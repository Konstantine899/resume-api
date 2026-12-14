import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import type { MediaReferences } from '../domain/ports';
import { collectMediaReferenceKeys } from './media-reference-keys';

/** Documents that may point at a media key (plan WU-2/D8). */
@Injectable()
export class PrismaMediaReferences implements MediaReferences {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async isReferenced(key: string): Promise<boolean> {
    return (await collectMediaReferenceKeys(this.prisma)).has(key.trim());
  }
}
