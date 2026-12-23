---
status: approved
epic: admin-content-write
created: '2026-11-01'
updated: '2026-12-23'
spec: SPEC.md
---

# TODO — modules/content (эпик E3, админский CRUD)

> План к [SPEC.md](./SPEC.md) (approved). Пункты сгорают удалением.
> Исторический эпик `about-admin-sections` (`stack`) закрыт и сохранён в git.

## Реализовано (код + unit-тесты)

- [x] Админский CRUD контента: `GET /about` и `GET /contact` без документа →
      `200` JSON `null`; частичные `PUT`; дефолты при создании About/Contact.
- [x] Nullable-поля `Project.category/status/metrics` и `About.portrait`
      (`null` → очистка/`undefined`).
- [x] `PUT /skills`: `techKey` и `invertInDarkOverride` сохраняются в
      JSON-колонке; дубликаты технологий → 400.
- [x] `PUT /technologies`: `url` обязателен только при создании (доменная
      ошибка 400), опционален при обновлении (сохраняется текущий `url`);
      `invertInDark` сохраняется при merge; `invertInDark: null` не
      добавлялся.
- [x] `DELETE` контента → `204` с пустым телом; гонка удаления (Prisma
      `P2025`) маппится в `ContentNotFoundError` (404) в
      `infrastructure/prisma-content.repository.ts` + unit-тест.
- [x] Публичный контракт `/public/skills` не расширен: `SkillTechnology.techKey`
      и `invertInDarkOverride` — админ-онли поля, не отдаются в
      `/public/skills` (strict-схема + mapper-тесты).
- [x] E2E-код: round-trip `GET /skills` и `GET /technologies` после `PUT`
      (проверка сохранения `techKey`/`invertInDarkOverride` и merge
      `invertInDark`/`url`), создание технологии без `url` → 400.
- [x] E12 mini-fix (`POST /content/import`): Swagger-only DTO
      (`import.dto.ts`) и `@ApiTags`/`@ApiOperation`/`@ApiResponse` в
      `import.controller.ts`; nullable `about.portrait`,
      `project.category/status/metrics` и `techKey`/`invertInDarkOverride`
      в `import-schemas.ts`; dry-run валидация `existing.update` технологии
      в `DryRunContentImporter`; контракт в `SPEC.md` §2.4; unit-тесты
      схем (`import-schemas.test.ts`) и dry-run импортёра
      (`import-transaction.test.ts`); e2e-фикстура обновлена под новые поля
      (сам e2e не запускался).

## Human gate (агенту запускать нельзя)

- [ ] `npm run test:e2e` (нужен PostgreSQL `db-test`; включает обновлённую
      E12-фикстуру `content-import.e2e-test.ts`).
- [ ] `npm run validate` (type-check + lint + format:check + test + e2e +
      build).
- [ ] PR в `dev`, ревью, merge — человеком.
