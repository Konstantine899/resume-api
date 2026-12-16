---
status: approved
created: '2026-12-16'
epic: user-preferences
spec: SPEC.md
---

# TODO — modules/users: эпик E5 (предпочтения пользователя)

Чек-лист = объём E5. Отметка `[x]` — реализовано и проверено: локальные
проверки (`type-check`, `lint`, `format:check`, unit, `build`) выполняет
агент, а e2e-прогон, `npm run validate` и слияние PR — человек
(см. P-9/P-10).

## Сделано в E5

- [x] **P-1. Модель и миграция:** Prisma enum'ы `Theme (LIGHT|DARK)` и
      `Language (EN|RU)`, колонки `theme`/`language` с дефолтами на `User`;
      миграция `20261216071451_add_user_preferences` создана человеком и
      применена; клиент сгенерирован (`npm run prisma:generate`). → SPEC U5.
- [x] **P-2. Домен:** `UserTheme`/`UserLanguage`, дефолты
      `DEFAULT_THEME`/`DEFAULT_LANGUAGE`, `assertTheme`/`assertLanguage`,
      `changePreferences` (частичное обновление), проверка в
      `reconstitute`. Domain без NestJS/Prisma/HTTP. → SPEC U-I4.
- [x] **P-3. Infrastructure:** `preference-mapping.ts` — явный маппинг
      `light|dark` ↔ `LIGHT|DARK` и `en|ru` ↔ `EN|RU`; неизвестное значение
      из хранилища → `UserDomainError`. → SPEC U5.
- [x] **P-4. Application:** `UserAccountsService.updatePreferences`
      возвращает полный профиль `{ id, email, role, theme, language }`
      (одна загрузка строки) или `null`, если аккаунта нет (контроллер
      отображает это в 401). → SPEC U6.
- [x] **P-5. HTTP:** `PATCH /users/me/preferences`, `@Authenticated()`
      (любая роль) через глобальный `AdminAccessGuard`; строгая zod-схема
      `{ theme?: light|dark, language?: en|ru }`, неизвестный ключ → 400
      `urn:resume-api:users.validation`, `{}` → 200 no-op; ответ — те же
      пять полей, что у `GET /auth/me`. `UsersModule` без `AuthModule`
      (цикла нет). → SPEC U3/U6.
- [x] **P-6. `GET /auth/me`:** ответ расширен до пяти полей
      (`MeResult`), `@ApiOkResponse` описывает
      `id, email, role, theme, language`. → auth SPEC C16/§1.4.
- [x] **P-7. Тесты:** unit — новый
      `presentation/users.controller.test.ts` (null → 401, отсутствие
      `req.user` → 401, успех передаёт `req.user.sub` в сервис); новый
      `presentation/users.schemas.test.ts` (пустое тело, частичные тела,
      неизвестный ключ, невалидные значения, не-объект, тег и `title`
      проблемы); обновлённый `application/user-accounts.service.test.ts`
      (профиль вместо пары предпочтений, `save` не вызывается для `{}`);
      `domain/user.test.ts` (атомарность `changePreferences` на смешанном
      патче); `infrastructure/preference-mapping.test.ts` (маппинг enum'ов).
      Route inventory — `UsersModule` в списке модулей и маршрут в проверке
      `IS_AUTHENTICATED_KEY`. E2E-набор `users/users.e2e-test.ts` написан
      (401 без токена / с мусорным токеном, 400 `theme: system` и лишний
      ключ с `title: Bad Request`, 200 `{}` с дефолтами на независимой
      фикстуре, 200 для `role: user`, happy path `dark`/`ru` + проверка
      через `GET /auth/me`); существующие проверки `/auth/me` дополнены
      `theme`/`language`. → SPEC U6.
- [x] **P-8. Спеки:** `spec/SPEC.md` (U-I4, U3, U5, U6, §1) и этот
      `TODO.md`; `../auth/spec/SPEC.md` (C16, §1.4).

## Гейт (решает человек)

- [x] **P-9.** Человек прогнал `npm run test:e2e` против `db-test`
      (порт 5433) перед слиянием — зелёный. Миграция
      `20261216071451_add_user_preferences` уже применена к тестовой БД;
      harness схему НЕ создаёт.
- [x] **P-10.** `npm run validate` зелёный на ветке (прогон человека);
      PR #49 влит squash-merge в `dev` (`8c13a15`).

## Сознательно вне скоупа (решает владелец продукта)

- [ ] **O-1. Значение темы `system`.** Сейчас домен знает только
      `light`/`dark`; следование системной теме — это UX-решение
      фронтенда, backend-контракт не меняется.
- [ ] **O-2. Дополнительные языки.** `Language` — enum из двух значений;
      третий язык требует миграции enum и согласования с фронтендом.
- [ ] **O-3. Хранение предпочтений гостя** (без аккаунта, на клиенте).
      Решение: пара фронтенда; серверная часть не затрагивается.
