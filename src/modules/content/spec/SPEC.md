---
status: approved
epic: admin-content-write
created: '2026-11-01'
updated: '2026-12-23'
spec: 2
pair: TODO.md
---

# SPEC — modules/content (админский CRUD и публичный read-model, эпик E3)

> Единственная копия backend-контракта вертикала `content` после эпика E3
> «Админка пишет в сервер». Исторические контракты (`about-admin-sections`
> / `stack`, SiteSettings) сохранены в git. Companion: [TODO.md](./TODO.md).
> Язык: русский.

## 1. Границы вертикала

- Слои DDD: `domain` (агрегаты и порты, без NestJS/HTTP/Prisma),
  `application` (use cases, команды, порты, ошибки), `infrastructure`
  (Prisma-адаптеры, транзакции), `presentation` (HTTP, zod-схемы, DTO).
- `domain` не импортирует Prisma/NestJS/HTTP. Маппинг ошибок Prisma —
  только в `infrastructure/prisma-content.repository.ts`.
- Ошибки: RFC 7807 (`application/problem+json`). Zod-валидация тела →
  400 `urn:resume-api:content.validation`; доменная ошибка
  (`ContentDomainError`) → 400; `ContentNotFoundError` → 404;
  `AboutConflictError` → 409 с `conflicts`.

## 2. Админский CRUD (аутентификация + admin)

### 2.1 Синглтоны `GET/PUT /about`, `GET/PUT /contact`

- `GET /about` и `GET /contact` без сохранённого документа отвечают
  `200` с JSON-литералом `null` (не `204` и не пустое тело).
- `PUT /about` без `fullName` при создании → 400 (доменная ошибка
  `About.fullName invalid`, не 500). При создании из частичного тела
  дефолты: `descriptions: []`, `stats: {}`, `ctaLabel: null`,
  `portrait`/`statLabels`/`stack` отсутствуют (`undefined`).
- `PUT /contact` без `email` при создании → 400 (`Contact.email required`).
  При создании из частичного тела дефолты: `texts: {}`, `formTexts: {}`,
  `socialLinks: {}`.
- `PUT` частичный: отсутствующее поле сохраняет текущее значение;
  `portrait: null` очищает портрет; `expectedUpdatedAt` в `PUT /about` —
  оптимистичная блокировка (несовпадение → 409, документ не меняется).
- `PUT /site/settings` и `GET /site/settings` — админские, ответ
  `{ resumeUrl: string | null }`; отсутствие `resumeUrl` в теле ничего не
  пишет.

### 2.2 Коллекции

- `POST /projects`, `POST /jobs` → 201; `PUT /:id` — частичное обновление;
  неизвестный id → 404.
- `DELETE` любого контента (`/projects/:id`, `/jobs/:id`,
  `/skills/:category`, `/technologies/:key`) → `204` с пустым телом;
  повторный/несуществующий ресурс → 404 RFC 7807.
- Гонка между предварительным `findBy*` и удалением: Prisma `P2025`
  маппится инфраструктурным адаптером в `ContentNotFoundError` (404), а не 500.
- `PUT /skills` принимает `SkillTechnology`: `name`, `iconSvg`,
  опциональные `invertInDark`, `iconFilter`, `techKey` (slug),
  `invertInDarkOverride`; дубликаты имён технологий → 400.
- `PUT /technologies`: `key` обязателен (slug). `url` (http(s) URL или
  базовый media-key) обязателен только при **создании** новой технологии:
  отсутствие `url` при создании → доменная ошибка 400 (не 500 и не запись
  без url). При обновлении существующей технологии `url` опционален —
  отсутствие сохраняет текущий `url`. `invertInDark` при merge
  сохраняется, если не передан; очистка через `null` не входит в контракт
  (не согласована).

### 2.3 Nullable-поля и дефолты

- `Project.category`, `Project.status`, `Project.metrics` допускают
  `null` при создании и в `PUT /projects/:id`; `null` нормализуется в
  отсутствие поля (`undefined`) в ответе и БД (`NULL`).
- `About.portrait` допускает `null` (очистка).
- Создание About/Contact из частичного тела заполняет безопасные дефолты
  (см. §2.1), а не падает 500.

### 2.4 Импорт контента `POST /content/import`

- Админский маршрут (`JwtAuthGuard` + `RolesGuard`): анонимный запрос →
  401, не-админ → 403. Тело `{ dump, dryRun? }`, strict-объект верхнего
  уровня; `dryRun` по умолчанию `true`. Невалидное тело → 400 RFC 7807
  (`tag: content.import.validation`).
- Алиасы верхнего уровня дампа (`normalizeLegacyDump`):
  - `about` ← `about | aboutContent | about_content | aboutData`;
  - `contact` ← `contact | contactContent | contact_content | contactData`;
  - `projects` ← `projects | project | projectsList`;
  - `skillCategories` ← `skillCategories | skills | skill_categories | categories | skillCategory`;
  - `jobs` ← `jobs | job | workHistory | work_history | employment | experiences`;
  - `technologies` ← `technologies | technology | tech | techList`.
- Ошибки валидации дампа **не** дают 400: они возвращаются в 200-отчёте
  (`validationErrors`, `errors`, `errorCount > 0`, нулевые counts).
- `dryRun: true` — предпросмотр отчёта: никаких записей и никакой
  инвалидации кеша.
- `dryRun: false` — применение одной атомарной транзакцией (через
  `ContentTransactionRunner`). Любая ошибка фазы apply откатывает все
  записи и возвращает 200 с `applied: false`, `willWrite: false` и
  `errors: [{ path: '(apply)', message }]`. Кеш `content` инвалидируется
  один раз после коммита; при dry-run, ошибке валидации или откате —
  не инвалидируется.
- Поля отчёта: `dryRun`, `willWrite`, `applied`, `counts`, `newCounts`,
  `updatedCounts`, `createdIds`, `updatedIds`, `new`, `updated`, `errors`,
  `validationErrors`, `errorCount`, `diff`.
- Nullable/`techKey`-паритет с E3: `about.portrait` и
  `Project.category/status/metrics` допускают `null` в дампе; доменные
  агрегаты нормализуют `null` → `undefined` (без preprocess-трансформов в
  zod). `SkillTechnology` в дампе принимает опциональные `techKey` (slug)
  и `invertInDarkOverride` (boolean) — как в `PUT /skills` (§2.2);
  сохраняются через `upsertSkillCategory` в JSON-колонке.

## 3. Публичный read-model (`/public/*`)

- Публичные ответы валидируются strict-схемами
  (`public-content.schema.ts`): лишний ключ запрещён; админские поля
  (`updatedAt`, `createdAt`, `expectedUpdatedAt`, внутренние id синглтонов)
  никогда не отдаются; условные поля отсутствуют при `undefined`.
- `/public/about` и `/public/contact` без документа отвечают `204` с
  пустым телом (в отличие от админских `GET /about` и `GET /contact`,
  которые отвечают `200 null`).
- **Админ-онли поля `SkillTechnology`**: `techKey` и
  `invertInDarkOverride` — административные поля и **не отдаются** в
  `/public/skills`. `publicSkillTechnologySchema` — strict-объект только с
  `name`, `iconSvg`, `invertInDark?`, `iconFilter?`; наличие `techKey` или
  `invertInDarkOverride` в публичном объекте отклоняется схемой, а
  `mapSkillCategory` их явно не переносит.
- Публичный контракт `/public/skills` не расширяется (никаких новых
  полей); `techKey`/`invertInDarkOverride` доступны только через
  админские `GET /skills` и `PUT /skills`.

## 4. Критерии готовности (наблюдаемые исходы)

- [x] `PUT /technologies` обновляет существующую запись без `url`,
      сохраняя текущий `url`; создание без `url` → 400 доменной ошибкой.
- [x] Prisma `P2025` в delete-адаптерах маппится в `ContentNotFoundError`
      (unit-тест адаптера; прочие ошибки Prisma пробрасываются как есть).
- [x] `GET /about` и `GET /contact` без документа → `200` JSON `null`.
- [x] Частичные `PUT` (About/Contact/Project/Job/Skills/Technologies) и
      merge технологий; nullable `Project.category/status/metrics` и
      `About.portrait`; дефолты при создании About/Contact.
- [x] `SkillTechnology.techKey` и `invertInDarkOverride` закреплены как
      админские поля и отсутствуют в `/public/skills` (strict-схема +
      mapper-тесты).
- [x] Unit-тесты схем/домена/use cases/адаптера обновлены и зелёные
      (`npm test`).
- [x] E12 mini-fix: Swagger-декораторы/DTO для `POST /content/import`;
      nullable-паритет `About.portrait` и `Project.category/status/metrics`
      и `techKey`/`invertInDarkOverride` в import-схемах; dry-run
      валидация обновления существующей технологии; `SPEC.md` §2.4;
      unit-тесты схем и dry-run импортёра.
- [ ] E2E round-trip (`GET /skills` и `GET /technologies` после `PUT`
      подтверждают сохранение JSON-полей и merge) — запуск `npm run test:e2e`
      на human gate.
- [ ] `npm run validate` — на human gate (требует PostgreSQL).

## 5. Вне скоупа

- `invertInDark: null` (очистка флага технологии) — не согласована.
- Расширение публичного контракта `/public/skills`.
- Frontend-контракт и UI; миграции данных.
