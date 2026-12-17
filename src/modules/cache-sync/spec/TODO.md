---
status: approved
created: '2026-12-17'
epic: cache-sync
spec: SPEC.md
---

# TODO — modules/cache-sync (эпик E9)

Чек-лист = объём E9. Отметка `[x]` — реализовано и проверено локальными
проверками агента (`type-check`, `lint`, `format:check`, unit, `build`).
E2E-прогон, `npm run validate` и слияние PR — гейты человека (см. ниже).

## Сделано

- [x] **C-1. Домен/порты:** `CacheStore`, `HealthProbe`, `MetricsRegistry`,
      `ProcessMetrics`, `DetailedHealthReport`; фиксированные ключи
      `PUBLIC_CONTENT_CACHE_KEYS` для семи `/public/*`. Domain без
      NestJS/HTTP/Prisma.
- [x] **C-2. In-process кэш:** `InMemoryCacheStore` — TTL 30 c, max 64,
      LRU-вытеснение, namespace `content`, инвалидация по поколению;
      unit-тесты на TTL/LRU/инвалидацию/статистику.
- [x] **C-3. Интеграция публичного чтения:** `PublicContentController`
      читает/пишет кэш под снятым поколением; успешные мутации контента
      инвалидируют namespace (unit-тест инвалидации).
- [x] **C-4. Пробы и отчёт:** `PrismaHealthProbe` (`SELECT 1`, таймаут 2 c),
      `UploadsHealthProbe` (`MediaStorage.writable()`), санитизация ошибок;
      `DetailedHealthService` — параллельные пробы, `status ok|error`,
      `checks.database`/`checks.uploads`, статистика кэша, `uptimeSeconds`,
      `app`.
- [x] **C-5. HTTP admin-only:** `GET /health/detailed` (`200`, `no-store`) и
      `GET /metrics` (Prometheus 0.0.4, `no-store`) без `@Public`/
      `@Authenticated` и роутовых guard-ов (глобальный default-deny
      `AdminAccessGuard`); unit-тесты контроллеров.
- [x] **C-6. Метрики:** `MetricsService` + `prometheus-format.ts` —
      фиксированные метки, `resume_api_build_info`, серии кэша
      `namespace="content"`, process-gauges, гистограмма health-check;
      детерминированный рендер; unit-тесты.
- [x] **C-7. Спеки/документация:** этот `TODO.md`, `SPEC.md`; строки
      `/health/detailed` и `/metrics` в `README.md`; раздел
      «Cache and metrics (admin-only)» в `CONFIG.md`.
- [x] **C-8. Тесты доступа (написаны):**
      `cache-sync.e2e-test.ts` (401/403, admin 200, отсутствие секретов/путей,
      инвалидация кэша end-to-end) и строки в
      `auth/access-control.e2e-test.ts`;
      `auth/route-inventory.test.ts` — оба маршрута непубличные, без маркера
      и guard-ов.

## Гейт (решает человек)

- [x] **H-1. E2E-прогон:** `npm run test:e2e` против `db-test` (порт 5433)
      зелёный: 20 файлов / 134 теста (2026-12-17), включая новые
      `cache-sync` и дополненный `access-control`.
- [x] **H-2. Полный pipeline:** `npm run validate` зелёный на ветке
      (CI/validate на PR #51).
- [x] **H-3. PR/слияние:** PR #51 влит в `dev` squash-коммитом `f46efa3`
      (ветка удалена); `status` переведён в итоговый.

## Вне скоупа

- Межпроцессная инвалидация/общий кэш (Redis и т.п.) — не в E9.
- Публикация `/metrics` и `/health/detailed` в обход админ-доступа.
- Кэширование медиа (`GET /media/:key` остаётся без in-process кэша).
- Публичный контракт метрик для фронтенда.
