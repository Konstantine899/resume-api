---
status: approved
created: '2026-12-15'
epic: contact-form
spec: SPEC.md
---

# TODO — modules/messages: эпик E4 (контактная форма)

Чек-лист = объём E4. Отметка `[x]` — выполнено: `npm run validate` зелёный
(type-check/lint/format:check/unit/e2e/build), PR влит в `dev`, статус пары
`approved`. Сознательно не сделанное остаётся `[ ]` с пометкой, кто решает.

## Сделано в E4

- [x] **M-1. Модель и миграция:** Prisma `ContactMessage` + enum
      `MessageStatus (NEW|READ|REPLIED)`; миграция
      `prisma/migrations/20261215084041_add_contact_message`; индексы
      `status` и `createdAt`. → SPEC §2. Клиент сгенерирован
      (`npm run prisma:generate`).
- [x] **M-2. Домен:** агрегат `ContactMessage` (`submit` / `reconstitute` /
      `transitionTo`), таблица `TRANSITIONS`, лимиты полей, нормализация
      email; `MessageDomainError`; порт `ContactMessageRepository`
      (`createdAt DESC` — часть контракта). Domain без NestJS/Prisma/HTTP.
      → SPEC §2, §8, §9; unit `domain/contact-message.test.ts`.
- [x] **M-3. Application:** `SubmitContactMessageUseCase`,
      `ListContactMessagesUseCase`, `UpdateContactMessageStatusUseCase`
      (идемпотентный no-op, 404 `MessageNotFoundError`, 409
      `MessageConflictError`). → SPEC §8; unit `application/use-cases.test.ts`.
- [x] **M-4. Infrastructure:** `PrismaContactMessageRepository` — явный
      `insert()` (`create`) и `save()` как compare-and-set по статусу,
      прочитанному до перехода: `updateMany` с условием
      `where: { id, status: previousStatus }` двигает только
      `status`/`readAt`/`repliedAt`; `count === 0` уточняется одним
      `findUnique` — строка есть ⇒ `MessageConflictError` (409, устаревший
      снимок не откатывает `REPLIED` в `READ`), строки нет ⇒
      `MessageNotFoundError` (404). Без upsert, сообщение неизменяемо. →
      SPEC §9 (M-I2).
- [x] **M-5. Публичный `POST /public/contact/messages`:** `@Public()` на
      методе, `@Throttle(5/60s)`, ответ `{ id, status, createdAt }`,
      honeypot `website` → decoy 201 без записи в БД и без PII в логах.
      → SPEC §3, §6, §7.
- [x] **M-6. Админский `GET /contact/messages`:** `JwtAuthGuard` +
      `RolesGuard` на обработчике, `{ items, total }`, newest-first,
      `status`/`skip`/`take`. → SPEC §3, §4; e2e.
- [x] **M-7. Админский `PATCH /contact/messages/:id`:** строгий
      `READ|REPLIED`, `NEW → READ` (`readAt`), `READ → REPLIED`
      (`repliedAt`), no-op 200, 409, 404, 400. → SPEC §8; e2e.
- [x] **M-8. Схемы и DTO:** strict zod-схемы публичного тела, query и
      PATCH; `parseOrThrow` → RFC 7807 `urn:resume-api:messages.validation`.
      Swagger-DTO только для `/openapi.json`. → SPEC §5; unit
      `presentation/message.schemas.test.ts`.
- [x] **M-9. E2E-набор `messages.e2e-test.ts`:** happy path + видимость в
      админском списке, невалидный email / короткое тело / лишний ключ →
      400 RFC 7807, honeypot, троттлинг 6-й → 429 (отдельное приложение,
      чтобы не израсходовать бюджет основного), 401 на GET, newest-first +
      `take`/`skip` + фильтр, все переходы PATCH. Написан; прогон — за
      человеком (`npm run test:e2e`).
- [x] **M-10. Спеки:** `spec/SPEC.md` + этот `TODO.md`.

## Гейт

- [x] **M-11.** `npm run validate` прошёл (type-check, lint, format:check,
      unit, e2e, build) → exit 0 на ветке, CI зелёный; PR #46 влит
      squash-merge в `dev` (`c0069ba`). Прогон e2e/validate выполнял человек.
- [x] **M-12.** Перед e2e-прогоном миграция
      `20261215084041_add_contact_message` применена к тестовой БД
      (`db-test`, порт 5433) человеком (harness схемы НЕ создаёт).

## Сознательно вне скоупа (решает владелец продукта)

- [ ] **O-1. Уведомления админу при новом обращении** (SMTP / webhook /
      очередь). Решение: владелец продукта; затрагивает инфраструктуру
      секретов и ретраев, поэтому отдельный эпик.
- [ ] **O-2. `DELETE /contact/messages/:id`.** Решение: владелец продукта —
      удаление персональных данных требует явной retention-политики.
- [ ] **O-3. Статус `ARCHIVED`** (архив вместо удаления). Решение: владелец
      продукта; добавляется миграцией enum + таблицей переходов.
- [ ] **O-4. Cursor-пагинация и поиск по тексту.** Решение: владелец
      продукта — нужен при росте объёма; текущий offset-контракт достаточен
      до тысяч строк.
- [ ] **O-5. Frontend-форма и её UX** (включая honeypot в разметке и
      локализацию). Решение: пара фронтенда, backend-контракт не меняется.
- [x] **O-6. Вынести `RolesGuard` из вертикали `content`.** Реализовано в
      рабочем дереве: гард живёт в
      `src/modules/auth/presentation/roles.guard.ts` — рядом с
      `JwtAuthGuard` и `AdminAccessGuard`; `AuthModule` объявляет его
      провайдером и экспортирует, локальные провайдеры убраны из
      `content`/`media`/`messages`. Поведение не изменилось: 403 с тегом
      `auth.forbidden` для не-admin; маршруты, гарды и их порядок прежние.
      Изменение выходит отдельным PR. Проверка `npm run validate` и
      слияние PR — за человеком, на момент записи не выполнены.
