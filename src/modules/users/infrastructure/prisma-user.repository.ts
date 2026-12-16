import { Inject, Injectable } from '@nestjs/common';

import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { UserRepository } from '../domain/user.repository';
import { User, UserEmailConflictError } from '../domain/user';
import { toDbLanguage, toDbTheme, toDomainLanguage, toDomainTheme } from './preference-mapping';
import { toDbRole, toDomainRole } from './role-mapping';

/** Prisma's unique-constraint violation code. */
const UNIQUE_CONSTRAINT_VIOLATION = 'P2002';

function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_CONSTRAINT_VIOLATION
  );
}

/**
 * Prisma implementation of `UserRepository` — the ONLY place where the
 * `User` table is touched (plan §2: Prisma stays inside infrastructure).
 */
@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async findByEmail(email: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { email } });
    return row ? this.toDomain(row) : null;
  }

  async findById(id: string): Promise<User | null> {
    const row = await this.prisma.user.findUnique({ where: { id } });
    return row ? this.toDomain(row) : null;
  }

  async create(user: User): Promise<void> {
    try {
      await this.prisma.user.create({
        data: {
          id: user.id,
          email: user.email,
          passwordHash: user.passwordHash,
          role: toDbRole(user.role),
          theme: toDbTheme(user.theme),
          language: toDbLanguage(user.language),
          createdAt: user.createdAt,
        },
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new UserEmailConflictError(user.email);
      }
      throw error;
    }
  }

  async save(user: User): Promise<void> {
    await this.prisma.user.upsert({
      where: { email: user.email },
      create: {
        id: user.id,
        email: user.email,
        passwordHash: user.passwordHash,
        role: toDbRole(user.role),
        theme: toDbTheme(user.theme),
        language: toDbLanguage(user.language),
        createdAt: user.createdAt,
      },
      update: {
        passwordHash: user.passwordHash,
        role: toDbRole(user.role),
        theme: toDbTheme(user.theme),
        language: toDbLanguage(user.language),
      },
    });
  }

  private toDomain(row: {
    id: string;
    email: string;
    passwordHash: string;
    role: string;
    theme: string;
    language: string;
    createdAt: Date;
  }): User {
    return User.reconstitute({
      id: row.id,
      email: row.email,
      role: toDomainRole(row.role),
      passwordHash: row.passwordHash,
      theme: toDomainTheme(row.theme),
      language: toDomainLanguage(row.language),
      createdAt: row.createdAt,
    });
  }
}
