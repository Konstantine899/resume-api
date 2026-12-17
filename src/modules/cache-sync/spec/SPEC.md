---
status: approved
created: '2026-12-17'
epic: cache-sync
---

# SPEC — modules/cache-sync (кэш контента, `/health/detailed`, `/metrics`)

Горизонтальный контекст E9: процесс-локальный кэш публичных read-моделей,
операторский подробный health-отчёт и Prometheus-метрики. Контракт additive:
новых переменных окружения и изменений схемы Prisma нет.

## 1. Границы модуля (DDD-вертикаль)

- `domain/` — порты (`CacheStore`, `HealthProbe`, `MetricsRegistry`,
  `ProcessMetrics`), ключи `PUBLIC_CONTENT_CACHE_KEYS` и чистый
  `prometheus-format.ts`; без NestJS/HTTP/Prisma.
- `application/` — `DetailedHealthService`, `MetricsService`; оркестрация
  проб и рендера, без HTTP-деталей.
- `infrastructure/` — `InMemoryCacheStore`, `InMemoryMetricsRegistry`,
  `NodeProcessMetrics`, `PrismaHealthProbe`, `UploadsHealthProbe`
  (адаптеры Prisma/ФС/процесса).
- `presentation/` — `DetailedHealthController` (`GET /health/detailed`) и
  `MetricsController` (`GET /metrics`); без `@Public`/`@Authenticated` и без
  роутовых guard-ов — доступ закрывает глобальный default-deny
  `AdminAccessGuard`.
- `cache-sync.module.ts` — composition root: `CACHE_STORE` (TTL 30 c,
  max 64), реестр метрик, пробы, оба контроллера; импортирует `PrismaModule`
  и `MediaModule` (для `MEDIA_STORAGE`).

## 2. In-process кэш публичного контента

- Один namespace `content`; ключи фиксированные (по одному на маршрут):
  `public:about`, `public:contact`, `public:projects`, `public:skills`,
  `public:jobs`, `public:technologies`, `public:site-settings`.
- TTL 30 000 мс, максимум 64 записи, вытеснение LRU по порядку вставки
  (`Map`); попадание обновляет позицию. Просроченная запись удаляется на
  чтении и не отдаётся.
- Инвалидация по поколению (`generation`): читатель снимает поколение до
  загрузки и пишет в кэш только если оно не изменилось; запись после
  инвалидации отбрасывается. Любая успешная мутация контента инвалидирует
  весь namespace (coarse invalidation), ошибка/конфликт — не инвалидирует.
- Кэшируются только семь анонимных `GET /public/*`. Медиа (`GET /media/:key`)
  НЕ кэшируется в процессе: файлы неизменяемы и отдаются с `ETag`.
- Семантика ответов не меняется: неконфигурируемые синглтоны → `204` с пустым
  телом (без `Cache-Control`/`Last-Modified`); коллекции → `200 []`/`200 [...]`;
  `200` JSON-ответы → `Cache-Control: public, max-age=0, must-revalidate` и
  `Last-Modified` из `updatedAt` (для пустой коллекции заголовок не ставится).
  Промах читает БД, попадание отдаёт сохранённый ответ без обращения к use case.

## 3. `GET /health/detailed` (только admin)

- Без маркера `@Public`/`@Authenticated` и без роутовых guard-ов: анонимный
  запрос → `401` `application/problem+json` `urn:resume-api:auth.required`;
  токен роли `user` → `403` `urn:resume-api:auth.forbidden`.
- Для admin всегда `200` (не `503`) с телом отчёта и `Cache-Control: no-store`:
  - `status`: `ok` если обе пробы `up`, иначе `error`;
  - `checks`: `{ database: 'up' | 'down', uploads: 'up' | 'down' }`;
  - `cache`: статистика namespace `content` (`entries`, `maxEntries`,
    `ttlMs`, `generation`, `hits`, `misses`, `sets`, `evictions`,
    `expirations`, `invalidations`);
  - `uptimeSeconds` (число), `app: { name, version }`.
- Пробы выполняются параллельно; длительность каждой наблюдается гистограммой
  `resume_api_health_check_duration_seconds{check}`. Каждая проба ограничена
  таймаутом 2 c; исключение пробы деградирует до `down`, не ломая отчёт.
- В тело и логи не попадают секреты, строки подключения (`postgresql://`),
  email, токены, абсолютные пути; ошибки БД санитизируются (URL-креденшелы
  заменяются). Отчёт содержит только статусы и скаляры.

## 4. `GET /metrics` (только admin)

- Доступ тот же (глобальный default-deny): `401`/`403` в RFC 7807.
- Ответ: `200`, `Content-Type: text/plain; version=0.0.4; charset=utf-8`,
  `Cache-Control: no-store`, тело — Prometheus text exposition 0.0.4.
- Метки фиксированные и низкокардинальные: `namespace="content"`,
  `check="database" | "uploads"`, `name`/`version` у build info. Никаких
  email/токенов/путей/строк подключения.
- Семейства: `resume_api_build_info`; кэш `resume_api_cache_entries`,
  `_max_entries`, `_ttl_seconds`, `_hits_total`, `_misses_total`, `_sets_total`,
  `_evictions_total`, `_expirations_total`, `_invalidations_total`
  (`namespace="content"`); процесс `resume_api_process_uptime_seconds`,
  `resume_api_process_resident_memory_bytes`; из реестра — гистограмма
  `resume_api_health_check_duration_seconds`.
- Рендер детерминирован (сортировка по имени и меткам) и без побочных
  эффектов; gauge-ы кэша/процесса считаются на каждый scrape.

## 5. Пробы

- `PrismaHealthProbe` — `SELECT 1` с таймаутом 2 c; при ошибке `down`;
  сообщение ошибки санитизируется перед логом.
- `UploadsHealthProbe` — проверка записи через `MediaStorage.writable()`;
  при исключении `down`; ошибка санитизируется.

## 6. Инварианты и вне скоупа

- `/health/live` и `/health/ready` остаются `@Public()` и не меняются по
  статусу/телу (пробы живости/готовности — отдельный `HealthModule`).
- Новых env-переменных нет (TTL/max — константы модуля); схема Prisma и
  миграции не меняются.
- Кэш и метрики процесс-локальные: при нескольких репликах у каждой свой кэш
  и свои счётчики; инвалидация не межпроцессная.
- Reverse proxy не должен публиковать `/health/detailed` и `/metrics`
  анонимно (это админские маршруты) и не должен пережимать ответы.
- Метрики не заменяют `/health/ready` и не являются публичным контрактом
  фронтенда.
