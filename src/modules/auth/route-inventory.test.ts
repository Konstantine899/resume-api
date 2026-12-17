import 'reflect-metadata';

import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { APP_GUARD } from '@nestjs/core';
import { describe, expect, it } from 'vitest';

import { AppModule } from '../../app.module';
import { HealthModule } from '../../health/health.module';
import { AssetsModule } from '../assets/assets.module';
import { CacheSyncModule } from '../cache-sync/cache-sync.module';
import { RolesGuard } from './presentation/roles.guard';
import { ContentModule } from '../content/content.module';
import { MediaModule } from '../media/media.module';
import { MessagesModule } from '../messages/messages.module';
import { UsersModule } from '../users/users.module';
import { AuthModule } from './auth.module';
import { AdminAccessGuard } from './presentation/admin-access.guard';
import { JwtAuthGuard } from './presentation/jwt-auth.guard';
import { IS_AUTHENTICATED_KEY } from './presentation/authenticated.decorator';
import { IS_PUBLIC_KEY } from './presentation/public.decorator';

type ControllerClass = { prototype: object };

interface RouteRecord {
  method: string;
  path: string;
  public: boolean;
  authenticated: boolean;
  guards: unknown[];
}

function joinPath(controllerPath: unknown, methodPath: unknown): string {
  const controller = Array.isArray(controllerPath)
    ? String(controllerPath[0])
    : String(controllerPath ?? '');
  const method = Array.isArray(methodPath) ? String(methodPath[0]) : String(methodPath ?? '');
  return [controller, method]
    .join('/')
    .split('/')
    .filter((segment) => segment.length > 0)
    .join('/');
}

function methodName(method: RequestMethod): string {
  return String(RequestMethod[method]);
}

function collectRoutes(controller: ControllerClass): RouteRecord[] {
  const controllerPath = Reflect.getMetadata(PATH_METADATA, controller);
  const prototype = controller.prototype as unknown as Record<string, unknown>;
  const routes: RouteRecord[] = [];
  // Mirror AdminAccessGuard's getAllAndOverride([handler, class]) semantics:
  // public/guards can be declared on the handler or on the controller class.
  const classPublic = Reflect.getMetadata(IS_PUBLIC_KEY, controller) === true;
  const classAuthenticated = Reflect.getMetadata(IS_AUTHENTICATED_KEY, controller) === true;
  const classGuards =
    (Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[] | undefined) ?? [];

  for (const name of Object.getOwnPropertyNames(prototype)) {
    if (name === 'constructor') {
      continue;
    }
    const handler = prototype[name];
    if (typeof handler !== 'function') {
      continue;
    }
    const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
    if (method === undefined) {
      continue;
    }
    const methodPath = Reflect.getMetadata(PATH_METADATA, handler);
    const handlerPublic = Reflect.getMetadata(IS_PUBLIC_KEY, handler) === true;
    const handlerAuthenticated = Reflect.getMetadata(IS_AUTHENTICATED_KEY, handler) === true;
    const handlerGuards =
      (Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[] | undefined) ?? [];
    routes.push({
      method: methodName(method),
      path: joinPath(controllerPath, methodPath),
      public: classPublic || handlerPublic,
      authenticated: classAuthenticated || handlerAuthenticated,
      guards: [...classGuards, ...handlerGuards],
    });
  }
  return routes;
}

function controllersOf(moduleClass: object): ControllerClass[] {
  return (Reflect.getMetadata('controllers', moduleClass) as ControllerClass[] | undefined) ?? [];
}

/**
 * Recursively collects `AppModule` and every statically imported module class
 * from Nest's `imports` metadata. Dynamic modules (for example
 * `ThrottlerModule.forRoot(...)`) and `forwardRef` wrappers are not module
 * classes and are skipped; they cannot carry controllers of their own.
 */
function collectModuleTree(moduleClass: object, seen = new Set<object>()): object[] {
  if (seen.has(moduleClass)) {
    return [];
  }
  seen.add(moduleClass);
  const imports = (Reflect.getMetadata('imports', moduleClass) as unknown[] | undefined) ?? [];
  const modules = [moduleClass];
  for (const imported of imports) {
    if (typeof imported === 'function') {
      modules.push(...collectModuleTree(imported, seen));
    }
  }
  return modules;
}

/** The seven feature modules that are expected to own controllers. */
const MODULES = [
  ContentModule,
  AuthModule,
  AssetsModule,
  MediaModule,
  MessagesModule,
  UsersModule,
  HealthModule,
  CacheSyncModule,
];

const APP_MODULES = collectModuleTree(AppModule);
const CONTROLLER_MODULES = APP_MODULES.filter(
  (moduleClass) => controllersOf(moduleClass).length > 0,
);
const ALL_CONTROLLERS = CONTROLLER_MODULES.flatMap((moduleClass) => controllersOf(moduleClass));

const ALL_ROUTES: RouteRecord[] = CONTROLLER_MODULES.flatMap((moduleClass) =>
  controllersOf(moduleClass).flatMap((controller) => collectRoutes(controller)),
);

const PUBLIC_ROUTES = ALL_ROUTES.filter((route) => route.public);
const routeKey = (route: RouteRecord): string => `${route.method} ${route.path}`;

/**
 * Explicit inventory of routes that are allowed to bypass the default-deny
 * `AdminAccessGuard`. Adding a new `@Public()` handler without listing it here
 * fails this test. This is the exact set of public routes: every entry must
 * exist and nothing else may be public.
 */
const GOLDEN_PUBLIC_ROUTES = new Set<string>([
  'GET public/about',
  'GET public/contact',
  'POST public/contact/messages',
  'GET public/projects',
  'GET public/skills',
  'GET public/jobs',
  'GET public/technologies',
  'GET public/site-settings',
  'GET media/:key',
  'GET health/live',
  'GET health/ready',
  'POST auth/register',
  'POST auth/login',
  'POST auth/refresh',
  'POST auth/logout',
]);

/** Every golden route must actually be public; the sets must match exactly. */
const REQUIRED_PUBLIC_ROUTES = GOLDEN_PUBLIC_ROUTES;

/**
 * POST routes that are allowed to be public even though every public mutation
 * is normally forbidden: the auth bootstrap endpoints, plus the anonymous
 * contact form (E4). The form is rate-limited per IP and honeypot-protected;
 * it is the only public mutation outside `/auth/*`.
 */
const PUBLIC_MUTATION_EXEMPT = new Set<string>([
  'POST auth/register',
  'POST auth/login',
  'POST auth/refresh',
  'POST auth/logout',
  'POST public/contact/messages',
]);

/**
 * The only public POST routes allowed under `/public/*`. The public read model
 * stays GET-only; a deliberate exception has to be listed here as well.
 */
const PUBLIC_POST_ROUTES = new Set<string>(['POST public/contact/messages']);

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const CONTRADICTORY_GUARDS = new Set<unknown>([JwtAuthGuard, RolesGuard]);

describe('route inventory', () => {
  it('discovers routes from controller modules imported by AppModule', () => {
    expect(ALL_ROUTES.length).toBeGreaterThan(0);
    expect(PUBLIC_ROUTES.length).toBeGreaterThan(0);
  });

  it('covers every controller-bearing module imported by AppModule', () => {
    expect(CONTROLLER_MODULES.length).toBeGreaterThan(0);
    for (const moduleClass of MODULES) {
      expect(CONTROLLER_MODULES).toContain(moduleClass);
    }
    // Bidirectional: the literal list must not silently drop a module that
    // gains a controller later, and the derived tree must not add one.
    for (const moduleClass of CONTROLLER_MODULES) {
      expect(MODULES).toContain(moduleClass);
    }
  });

  it('forbids class-level @Public() on every controller', () => {
    expect(ALL_CONTROLLERS.length).toBeGreaterThan(0);
    for (const controller of ALL_CONTROLLERS) {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, controller)).not.toBe(true);
    }
  });

  it('keeps every @Public() route in the explicit golden allowlist', () => {
    for (const route of PUBLIC_ROUTES) {
      expect(GOLDEN_PUBLIC_ROUTES.has(routeKey(route))).toBe(true);
    }
  });

  it('exposes the required public read/auth routes', () => {
    const actual = new Set(PUBLIC_ROUTES.map(routeKey));
    for (const route of REQUIRED_PUBLIC_ROUTES) {
      expect(actual.has(route)).toBe(true);
    }
  });

  it('allows no public mutating route outside the auth bootstrap exception', () => {
    for (const route of PUBLIC_ROUTES) {
      if (MUTATING_METHODS.has(route.method)) {
        expect(PUBLIC_MUTATION_EXEMPT.has(routeKey(route))).toBe(true);
      }
    }
  });

  it('public content and health routes are GET-only outside the listed POST exception', () => {
    for (const route of PUBLIC_ROUTES) {
      if (!route.path.startsWith('public/') && !route.path.startsWith('health/')) {
        continue;
      }
      if (PUBLIC_POST_ROUTES.has(routeKey(route))) {
        expect(route.method).toBe('POST');
      } else {
        expect(route.method).toBe('GET');
      }
    }
  });

  it('registers AdminAccessGuard as a global APP_GUARD in AppModule', () => {
    const providers =
      (Reflect.getMetadata('providers', AppModule) as Array<Record<string, unknown>> | undefined) ??
      [];
    const hasGlobalAdminGuard = providers.some(
      (provider) => provider.provide === APP_GUARD && provider.useClass === AdminAccessGuard,
    );
    expect(hasGlobalAdminGuard).toBe(true);
  });

  it('never combines @Public() with an explicit JwtAuthGuard/RolesGuard', () => {
    for (const route of PUBLIC_ROUTES) {
      for (const guard of route.guards) {
        expect(CONTRADICTORY_GUARDS.has(guard)).toBe(false);
      }
    }
  });

  it('keeps /assets/* routes protected', () => {
    const assetsRoutes = ALL_ROUTES.filter((route) => route.path.startsWith('assets'));
    expect(assetsRoutes.length).toBeGreaterThan(0);
    for (const route of assetsRoutes) {
      expect(route.public).toBe(false);
    }
  });

  it('marks PATCH users/me/preferences as @Authenticated() for any role', () => {
    const route = ALL_ROUTES.find((entry) => routeKey(entry) === 'PATCH users/me/preferences');
    expect(route).toBeDefined();
    expect(route?.public).toBe(false);
    expect(route?.authenticated).toBe(true);
    // Authentication is the global AdminAccessGuard's job: no route-level
    // JwtAuthGuard/RolesGuard (which would pull AuthModule into UsersModule).
    expect(route?.guards).toEqual([]);
  });

  it.each(['GET health/detailed', 'GET metrics'])(
    'keeps %s non-public, unmarked and free of route-level guards',
    (key) => {
      const route = ALL_ROUTES.find((entry) => routeKey(entry) === key);
      expect(route).toBeDefined();
      expect(route?.public).toBe(false);
      expect(route?.authenticated).toBe(false);
      // Admin-only via the global default-deny AdminAccessGuard (no @Public,
      // no @Authenticated, no route guards).
      expect(route?.guards).toEqual([]);
    },
  );
});
