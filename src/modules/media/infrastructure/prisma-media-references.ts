import { Inject, Injectable } from '@nestjs/common';

import { PrismaService } from '../../../prisma/prisma.service';
import { isMediaKeyReferenced } from '../domain/media-reference';
import type { MediaReferences } from '../domain/ports';
import { collectMediaReferenceKeys } from './media-reference-keys';

/** Documents that may point at a media key (plan WU-2/D8). */
@Injectable()
export class PrismaMediaReferences implements MediaReferences {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async isReferenced(key: string): Promise<boolean> {
    return isMediaKeyReferenced(await this.collectAll(), key);
  }

  async collectAll(): Promise<ReadonlySet<string>> {
    return collectMediaReferenceKeys(this.prisma);
  }
}
