---
status: approved
created: '2026-12-15'
epic: contact-form
pair: TODO.md
---

# SPEC — modules/messages (контракт контактной формы, эпик E4)

> Единственная копия контракта вертикала `messages`. Критерии — наблюдаемые
> исходы; каждый размечен слоем (domain / application / infrastructure /
> presentation), в котором наблюдаемость закрепляется тестом. Companion:
> [TODO.md](./TODO.md). Язык: русский.

## 1. Назначение и границы вертикала

- Новый `src/modules/messages/` по шаблону вертикалов `content`/`media`:
  `domain/`, `application/`, `infrastructure/`, `presentation/`, модуль
  `messages.module.ts`.
- Вертикал владеет одним агрегатом — `ContactMessage` (обращение из
  контактной формы): публичный приём, админское чтение и жизненный цикл
  статусов.
- Domain не зависит от NestJS, Prisma, HTTP и файловой системы. Порты —
  `domain/ports.ts` (`ContactMessageRepository`); Prisma — только адаптер
  `infrastructure/prisma-contact-message.repository.ts`.
- Кросс-контекстные зависимости: `auth` (JWT-гард), `content` (`RolesGuard`),
  глобальный `PrismaModule`. Обратного импорта нет: `auth`/`content` о
  `messages` не знают.
- Вертикал НЕ владеет: аутентификацией, контентными документами, медиа,
  отправкой писем (см. §10).

## 2. Модель и индексы

Prisma-модель `ContactMessage` (миграция
`prisma/migrations/20261215084041_add_contact_message`):

| Поле        | Тип             | Смысл                                   |
| ----------- | --------------- | --------------------------------------- |
| `id`        | `TEXT` (uuid)   | PK, назначает сервер                    |
| `email`     | `TEXT`          | адрес отправителя, trim + lowercase     |
| `subject`   | `TEXT?`         | тема, опционально                       |
| `body`      | `TEXT`          | текст обращения                         |
| `source`    | `TEXT?`         | откуда пришла форма (метка страницы)    |
| `locale`    | `TEXT?`         | `en` / `ru`, ограничивается приложением |
| `status`    | `MessageStatus` | `NEW` по умолчанию                      |
| `createdAt` | `TIMESTAMP(3)`  | момент приёма                           |
| `readAt`    | `TIMESTAMP(3)?` | выставляется переходом в `READ`         |
| `repliedAt` | `TIMESTAMP(3)?` | выставляется переходом в `REPLIED`      |

Enum `MessageStatus = NEW | READ | REPLIED`.

Индексы (ровно два, оба под админский список):

- `@@index([status])` — фильтр `?status=`;
- `@@index([createdAt])` — порядок `createdAt DESC` и offset-пагинация.

`locale` хранится строкой (не enum БД): набор значений — ответственность
приложения, расширение словаря не требует миграции.

## 3. Маршруты и точные коды ответов

### `POST /public/contact/messages` (анонимный)

- 201 — тело ТОЛЬКО `{ id, status, createdAt }` (`MessageReceiptDto`);
  email, тело и прочие поля не возвращаются никогда.
- 201 — honeypot-ветка: тот же shape, `id` — случайный decoy-uuid, строки в
  БД нет (§6).
- 400 — схема не прошла (в т.ч. лишний ключ, невалидный email, тело
  короче 10 символов); RFC 7807, `type: urn:resume-api:messages.validation`.
- 429 — исчерпан лимит 5/60s для IP (§7).
- 401/403 на этот маршрут не отвечают: он `@Public()`.

### `GET /contact/messages` (админский)

- 200 — `{ items: MessageDto[], total }`; порядок `createdAt DESC`;
  `total` — количество строк по фильтру, не размер страницы.
- 400 — невалидный query (`take` вне 1..100, `skip` вне 0..10000,
  `status` вне enum); `type: urn:resume-api:messages.validation`.
- 401 — нет/просрочен access-токен, `type: urn:resume-api:auth.required`.
- 403 — аутентифицирован, но не admin, `type: urn:resume-api:auth.forbidden`.

Query: `status?` (`NEW|READ|REPLIED`), `skip` (default 0, max 10000),
`take` (default 20, max 100). Query-схема НЕ `.strict()`: посторонние
параметры (cache-buster, аналитика) игнорируются.

### `PATCH /contact/messages/:id` (админский)

- 200 — обновлённый `MessageDto`; также для идемпотентного no-op.
- 400 — `id` не uuid или тело не прошло `.strict()`-схему
  (`status` только `READ|REPLIED`).
- 401 / 403 — как у GET.
- 404 — сообщения с таким `id` нет (`MessageNotFoundError`).
- 409 — недопустимый переход (`MessageConflictError`, RFC 7807,
  `title: Conflict`).

## 4. Доступ

- Публичный ровно один обработчик: `POST /public/contact/messages` помечен
  `@Public()` НА МЕТОДЕ. Класс контроллера намеренно не помечен, чтобы
  будущий обработчик не стал анонимным по неосторожности.
- `GET /contact/messages` и `PATCH /contact/messages/:id` защищены явно
  (`JwtAuthGuard` + `RolesGuard`) на каждом обработчике — как в
  `content.controller.ts`.
- Default-deny `AdminAccessGuard` продолжает закрывать всё остальное;
  новых исключений, кроме одного `@Public()`-метода, нет.
- Мутирующие методы (`PATCH`) публичными не бывают; `POST` публичен только
  на этом маршруте.

## 5. Валидация

Zod — единственная инстанция валидации (`presentation/message.schemas.ts`);
`parseOrThrow` переводит вердикт в ветку 400 RFC 7807.

Публичное тело (`.strict()` — лишний ключ → 400):

| Поле      | Правило                                    |
| --------- | ------------------------------------------ |
| `email`   | trim, lowercase, email-формат, длина ≤ 254 |
| `body`    | trim, длина 10..5000                       |
| `subject` | trim, 1..150, опционально                  |
| `source`  | trim, 1..64, опционально                   |
| `locale`  | `en` \| `ru`, опционально                  |
| `website` | honeypot, ≤ 200, опционально (§6)          |

Домен повторяет те же лимиты (`domain/contact-message.ts`) как защита в
глубину; расхождение лимитов — баг.

Админский `PATCH`: `{ status: 'READ' | 'REPLIED' }`, `.strict()`.
`NEW` — стартовое состояние, а не цель патча (400). `id` — `z.uuid()`.

## 6. Honeypot `website`

- Реальный браузер оставляет поле пустым; наивный бот заполняет.
- Валидация honeypot намеренно мягкая (≤ 200, без формата), чтобы
  заполненное поле доходило до decoy-ветки, а не превращалось в 400.
- `website` непустой после trim → 201 с decoy-`id`; в БД ничего не
  пишется, строка не создаётся, счётчик админского списка не меняется.
- Форма ответа идентична настоящему 201 — бот не получает сигнала.
- В лог уходит только debug-строка без email и без тела; id decoy в лог не
  пишется. Персональные данные (email, body) не логируются ни в одной ветке.

## 7. Троттлинг

- На публичном POST — `@Throttle({ default: { limit: 5, ttl: 60_000 } })`:
  5 запросов в минуту на IP для ЭТОГО обработчика.
- Глобальный лимит `default` 100/60s продолжает действовать для остальных
  маршрутов; per-route override его не отключает, а заменяет для данного
  обработчика.
- Ключ бакета — обработчик + IP, поэтому публичная форма не расходует
  бюджет админских маршрутов и наоборот.
- Guard выполняется ДО pipes: запрос с невалидным телом тоже расходует
  квоту и 6-й отвечает 429. 429 — RFC 7807 (`application/problem+json`).

## 8. Статусы и переходы

- `NEW → READ` — выставляет `readAt`.
- `READ → REPLIED` — выставляет `repliedAt`, `readAt` сохраняется.
- `REPLIED` — терминален: любой переход из него (в т.ч. назад в `READ`) → 409.
- `NEW → REPLIED` → 409; строка не меняется.
- Повтор текущего статуса (`READ → READ`, `REPLIED → REPLIED`) —
  идемпотентный no-op: 200, состояние и timestamps не меняются, запись в БД
  не выполняется (двойной клик админской кнопки не даёт ошибку).
- Отклонённый переход (409) не изменяет строку: ни `status`, ни timestamps.
- Переходы описаны одной таблицей в домене (`TRANSITIONS`) —
  единственный источник истины.

## 9. Инварианты

- **M-I1 — сервер владеет состоянием:** `id`, `status`, `createdAt`,
  `readAt`, `repliedAt` назначает сервер; клиент их не присылает и не может
  переопределить (strict-схемы отклоняют такие ключи).
- **M-I2 — сообщение не редактируется:** репозиторий обновляет ТОЛЬКО
  `status`, `readAt`, `repliedAt`; email, тело, subject, source, locale и
  `createdAt` неизменяемы после создания.
- **M-I3 — `REPLIED` терминален.**
- **M-I4 — email нормализуется** (trim + lowercase) до записи.
- **M-I5 — персональные данные не логируются:** ни email, ни тело не
  попадают в логи; в лог допустим только id.
- **M-I6 — список newest-first** (`createdAt DESC`) задан адаптером, а не
  вызывающим; `total` считается по тому же фильтру.
- **M-I7 — ошибки только RFC 7807** (`application/problem+json`), без
  утечки деталей схемы за пределы `detail`.

## 10. Вне скоупа

- Уведомления админу (SMTP/webhook/очередь) — решение владельца продукта.
- `DELETE /contact/messages/:id` и статус `ARCHIVED` — решение владельца
  продукта (сейчас обращение — запись, а не контентный документ).
- Cursor-пагинация и поиск по тексту — решение владельца при росте объёма.
- Frontend-форма и её UX — пары фронтенда, backend не трогают.
