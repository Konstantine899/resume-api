import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Res,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/presentation/jwt-auth.guard';
import { RolesGuard } from '../../auth/presentation/roles.guard';
import type {
  AboutContentProps,
  ContactContentProps,
  JobProps,
  ProjectProps,
  SkillCategoryProps,
  TechnologyProps,
} from '../domain/aggregates';
import type { Response } from 'express';
import {
  aboutUpsertSchema,
  contactUpsertSchema,
  projectCreateSchema,
  projectUpdateSchema,
  skillCategoryUpsertSchema,
  technologyUpsertSchema,
  jobCreateSchema,
  jobUpdateSchema,
} from './content.schemas';
import {
  UpsertAboutUseCase,
  GetAboutUseCase,
  UpsertContactUseCase,
  GetContactUseCase,
  CreateProjectUseCase,
  UpdateProjectUseCase,
  DeleteProjectUseCase,
  GetProjectUseCase,
  ListProjectsUseCase,
  UpsertSkillCategoryUseCase,
  DeleteSkillCategoryUseCase,
  ListSkillCategoriesUseCase,
  CreateJobUseCase,
  UpdateJobUseCase,
  DeleteJobUseCase,
  GetJobUseCase,
  ListJobsUseCase,
  UpsertTechnologyUseCase,
  DeleteTechnologyUseCase,
  ListTechnologiesUseCase,
} from '../application/use-cases';
import type {
  AboutUpsertCommand,
  ContactUpsertCommand,
  ProjectCreateCommand,
  ProjectUpdateCommand,
  SkillCategoryUpsertCommand,
  TechnologyUpsertCommand,
  JobCreateCommand,
  JobUpdateCommand,
} from '../application/commands';

const GUARDS = [JwtAuthGuard, RolesGuard];

function parseOrThrow<T>(
  schema: {
    safeParse: (v: unknown) => { success: boolean; data?: unknown; error?: { message: string } };
  },
  body: unknown,
): T {
  const r = schema.safeParse(body);
  if (!r.success) {
    throw new BadRequestException({
      tag: 'content.validation',
      message: r.error?.message ?? 'invalid body',
    });
  }
  return r.data as T;
}

@Controller('about')
export class AboutController {
  constructor(
    private readonly getAbout: GetAboutUseCase,
    private readonly upsertAbout: UpsertAboutUseCase,
  ) {}
  @Get() async get(@Res() res: Response): Promise<void> {
    const result = await this.getAbout.execute();
    // A bare `null` return would be sent as an empty body by Nest; write the
    // JSON literal `null` explicitly so clients always receive valid JSON.
    res.status(HttpStatus.OK).json(result ? result.toProps() : null);
  }
  @Put()
  @UseGuards(...GUARDS)
  async upsert(
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AboutContentProps> {
    const cmd: AboutUpsertCommand = parseOrThrow<AboutUpsertCommand>(aboutUpsertSchema, body);
    const result = await this.upsertAbout.execute(cmd);
    if (result.replacedMediaKey) {
      res.setHeader('X-Replaced-Media-Key', result.replacedMediaKey);
    }
    return result.content.toProps();
  }
}

@Controller('contact')
export class ContactController {
  constructor(
    private readonly getContact: GetContactUseCase,
    private readonly upsertContact: UpsertContactUseCase,
  ) {}
  @Get() async get(@Res() res: Response): Promise<void> {
    const result = await this.getContact.execute();
    res.status(HttpStatus.OK).json(result ? result.toProps() : null);
  }
  @Put() @UseGuards(...GUARDS) async upsert(@Body() body: unknown): Promise<ContactContentProps> {
    const cmd: ContactUpsertCommand = parseOrThrow<ContactUpsertCommand>(contactUpsertSchema, body);
    const result = await this.upsertContact.execute(cmd);
    return result.toProps();
  }
}

@Controller('projects')
export class ProjectController {
  constructor(
    private readonly list: ListProjectsUseCase,
    private readonly get: GetProjectUseCase,
    private readonly create: CreateProjectUseCase,
    private readonly update: UpdateProjectUseCase,
    private readonly remove: DeleteProjectUseCase,
  ) {}
  @Get() async listAll(): Promise<ProjectProps[]> {
    const items = await this.list.execute();
    return items.map((item) => item.toProps());
  }
  @Get(':id') async getOne(@Param('id') id: string): Promise<ProjectProps> {
    const item = await this.get.execute(id);
    return item.toProps();
  }
  @Post() @UseGuards(...GUARDS) async createOne(@Body() body: unknown): Promise<ProjectProps> {
    const cmd: ProjectCreateCommand = parseOrThrow<ProjectCreateCommand>(projectCreateSchema, body);
    const item = await this.create.execute(cmd);
    return item.toProps();
  }
  @Put(':id') @UseGuards(...GUARDS) async updateOne(
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ProjectProps> {
    const cmd: ProjectUpdateCommand = parseOrThrow<ProjectUpdateCommand>(projectUpdateSchema, body);
    cmd.id = id;
    const item = await this.update.execute(cmd);
    return item.toProps();
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(...GUARDS)
  removeOne(@Param('id') id: string) {
    return this.remove.execute(id);
  }
}

@Controller('skills')
export class SkillController {
  constructor(
    private readonly list: ListSkillCategoriesUseCase,
    private readonly upsert: UpsertSkillCategoryUseCase,
    private readonly remove: DeleteSkillCategoryUseCase,
  ) {}
  @Get() async listAll(): Promise<SkillCategoryProps[]> {
    const items = await this.list.execute();
    return items.map((item) => item.toProps());
  }
  @Put() @UseGuards(...GUARDS) async upsertOne(@Body() body: unknown): Promise<SkillCategoryProps> {
    const cmd: SkillCategoryUpsertCommand = parseOrThrow<SkillCategoryUpsertCommand>(
      skillCategoryUpsertSchema,
      body,
    );
    const item = await this.upsert.execute(cmd);
    return item.toProps();
  }
  @Delete(':category')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(...GUARDS)
  removeOne(@Param('category') category: string) {
    return this.remove.execute(category);
  }
}

@Controller('jobs')
export class JobController {
  constructor(
    private readonly list: ListJobsUseCase,
    private readonly get: GetJobUseCase,
    private readonly create: CreateJobUseCase,
    private readonly update: UpdateJobUseCase,
    private readonly remove: DeleteJobUseCase,
  ) {}
  @Get() async listAll(): Promise<JobProps[]> {
    const items = await this.list.execute();
    return items.map((item) => item.toProps());
  }
  @Get(':id') async getOne(@Param('id') id: string): Promise<JobProps> {
    const item = await this.get.execute(id);
    return item.toProps();
  }
  @Post() @UseGuards(...GUARDS) async createOne(@Body() body: unknown): Promise<JobProps> {
    const cmd: JobCreateCommand = parseOrThrow<JobCreateCommand>(jobCreateSchema, body);
    const item = await this.create.execute(cmd);
    return item.toProps();
  }
  @Put(':id') @UseGuards(...GUARDS) async updateOne(
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<JobProps> {
    const cmd: JobUpdateCommand = parseOrThrow<JobUpdateCommand>(jobUpdateSchema, body);
    cmd.id = id;
    const item = await this.update.execute(cmd);
    return item.toProps();
  }
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(...GUARDS)
  removeOne(@Param('id') id: string) {
    return this.remove.execute(id);
  }
}

@Controller('technologies')
export class TechnologyController {
  constructor(
    private readonly list: ListTechnologiesUseCase,
    private readonly upsert: UpsertTechnologyUseCase,
    private readonly remove: DeleteTechnologyUseCase,
  ) {}
  @Get() async listAll(): Promise<TechnologyProps[]> {
    const items = await this.list.execute();
    return items.map((item) => item.toProps());
  }
  @Put() @UseGuards(...GUARDS) async upsertOne(@Body() body: unknown): Promise<TechnologyProps> {
    const cmd: TechnologyUpsertCommand = parseOrThrow<TechnologyUpsertCommand>(
      technologyUpsertSchema,
      body,
    );
    const item = await this.upsert.execute(cmd);
    return item.toProps();
  }
  @Delete(':key')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(...GUARDS)
  removeOne(@Param('key') key: string) {
    return this.remove.execute(key);
  }
}
