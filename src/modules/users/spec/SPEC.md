---
status: approved
created: 2026-10-25
epic: backend-platform
step: 3
---

# Users — контракт модуля (краткий; Шаг 3 плана backend-платформы)

Контекст `users` владеет агрегатом `User` (роли `admin` и `user`) и жизненным
циклом учётных записей. Единственная копия контракта. Детали кросс-контекстной
интеграции — в `../auth/spec/SPEC.md` (§1.4).

## 1. Доменная модель (domain)

Агрегат `User`: `id` (uuid), `email` (нормализуется в lowercase, уникален),
`role` (`admin` — сид; `user` — публичная регистрация), `passwordHash`
(PHC-строка argon2id; параметры хранятся в ней же, рядом с хешем),
`theme` (UI-тема `light`/`dark`, дефолт `light`), `language` (язык интерфейса
`en`/`ru`, дефолт `en`), `createdAt`. `theme` и `language` — предпочтения
самого пользователя (эпик E5): их меняет только `PATCH /users/me/preferences`.

Инварианты:

- **U-I1** — email непустой, валидный формат, нормализован (trim + lowercase)
  до записи.
- **U-I2** — `role` только `admin` (seed) или `user` (публичная регистрация);
  произвольная роль на уровне агрегата невозможна.
- **U-I3** — `passwordHash` — PHC-строка `$argon2id$...`; верификация пароля —
  ответственность auth (argon2id OWASP-профиль), не домена `users`.
- **U-I4** — `theme` только `light` или `dark` (значения `system` нет),
  `language` только `en` или `ru`; проверка — в методах агрегата
  (`assertTheme`/`assertLanguage`, `changePreferences`), не только в HTTP-слое.

Порт `UserRepository` (domain) → реализация Prisma только в
`infrastructure/`.

## 2. Наблюдаемые критерии

| #   | Критерий                                                                                                                                                                                                                                                                                                          | Слой                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| U1  | `npm run seed:admin` (CLI): idempotent upsert по `ADMIN_EMAIL`; созданный/обновлённый юзер имеет `role=admin` и пароль из env (min 12), верифицируется argon2id                                                                                                                                                   | application + infrastructure |
| U2  | Повторный запуск `seed:admin` не создаёт дубликат (unique по email), обновляет пароль при изменении env                                                                                                                                                                                                           | application                  |
| U3  | Единственный HTTP-маршрут users — аутентифицированный self-service `PATCH /users/me/preferences` (любая роль, `@Authenticated()`); публичных users-read-эндпоинтов нет (users-read → 404)                                                                                                                         | presentation                 |
| U4  | auth получает креденшелы ТОЛЬКО через application-фасад `UserAccountsService`; домен `users` не импортируется в auth                                                                                                                                                                                              | application (граница)        |
| U5  | Миграция `20261216071451_add_user_preferences` добавляет enum-типы `Theme` (`LIGHT`/`DARK`) и `Language` (`EN`/`RU`) и две enum-колонки `theme`/`language` с дефолтами на существующей таблице `User` (сама таблица и unique-index по email созданы более ранней миграцией); Prisma-код только в `infrastructure` | infrastructure               |
| U6  | `PATCH /users/me/preferences` (strict zod `{theme?: light\|dark, language?: en\|ru}`): неизвестный ключ или невалидное значение → 400 `urn:resume-api:users.validation`; `{}` → 200 no-op; 200 возвращает полный профиль `{id, email, role, theme, language}`; без токена / с токеном удалённой учётки → 401      | presentation + application   |

## 3. Границы (НЕ в этом шаге)

- Публичная регистрация реализована в auth (`POST /auth/register`) через
  фасад users. Self-service ограничен предпочтениями `theme`/`language` (U6);
  смена email и пароля с публичного API отсутствует (OPEN-A2: password-reset
  out of scope).
- Ролевая модель с 403 (RolesGuard) уже подключена на контентных
  write-эндпоинтах.
