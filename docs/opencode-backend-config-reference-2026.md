# OpenCode V2 — проектная конфигурация `resume-backend`

Каноническая копия — этот файл в репозитории `resume-api` (`docs/opencode-backend-config-reference-2026.md`), редактируется только через PR в `dev`.

## 1. Контекст

`resume-backend` — NestJS 12 + TypeScript 6 (strict, NodeNext, decorators) + Prisma 7 + PostgreSQL 17 + zod 4. Тесты: Vitest 5 (unit `src/**/*.test.ts`, e2e `src/**/*.e2e-test.ts`, e2e требует реальный Postgres). ESLint 10 flat config, Prettier 3, husky + lint-staged.

Локально установлен Node **26.13.0**, но репозиторий зафиксирован на **24.13.1** (`.node-version`, `engines.node: >=24 <25`, `node:24-slim`). CI использует `.node-version`. Это divergence допустим: конфигурация не привязана к локальному Node.

Репозиторий был восстановлен из расхождения: локальный `master` не имел коммитов, исходники были untracked, а `origin/dev` содержал устаревшую V1-конфигурацию OpenCode с хардкодом `D:/Dev/...` и `/mnt/d/...`. Перед настройкой создан snapshot `snapshot/backend-current-2026-12-06` (`967d1b9`), затем текущие исходники поверхены на `origin/dev` (`32d5abd`).

## 2. Принципы конфигурации

1. Root `opencode.json` — только инфраструктура: `$schema`, `default_agent`, `formatter`, `mcp`, `references`, `instructions`. Никаких inline `agents`/`commands`.
2. `AGENTS.md` не объявляется в `instructions` — OpenCode V2 находит его автоматически; дублирование убрано.
3. Все роли и команды живут в `.opencode/agents/*.md` и `.opencode/commands/*.md`.
4. Устаревший `.opencode/opencode.json` удалён: он перекрывал root config и содержал V1-ключи `agent`/`permission`/`tools`.
5. Политики безопасности — machine-enforced через упорядоченные `permissions` rules, а не только текст в промпте.
6. Никаких хардкод-путей `D:/...`, `/mnt/c/...`, `/mnt/d/...` внутри конфигурации.
7. `lsp` удалён: V2 сохраняет ключ в схеме, но не запускает language servers. Реальные проверки — `npm run type-check` и `npx prisma validate`.
8. Оркестрация выделена в отдельную роль `backend-orchestrator`: `backend-plan` стал листовым аналитиком. Делегирование плоское из-за `subagent_depth = 1`; состояние хранится только в `~/.opencode/orchestration/*`.

## 3. Состав файлов

| Файл                                     | Строк | Роль                                                      |
| ---------------------------------------- | ----: | --------------------------------------------------------- |
| `opencode.json`                          |    44 | инфраструктура, default agent, formatter, MCP, references |
| `AGENTS.md`                              |    31 | auto-discovered инструкция, правила DDD/безопасности/Git  |
| `.opencode/agents/*.md`                  |   813 | 5 ролей                                                   |
| `.opencode/commands/*.md`                |    77 | 10 slash-команд                                           |
| `.opencode/skills/*/SKILL.md`            |    35 | 7 процедур                                                |
| `config/opencode-contract.json`          |  1360 | машиночитаемый контракт V2                                |
| `scripts/check-opencode-contract.mts`    |   896 | проверка контракта + V2-shape + инварианты + self-test    |
| `scripts/generate-opencode-contract.mts` |   107 | генератор контракта из frontmatter                        |
| `scripts/opencode-doctor.mts`            |    45 | единая read-only проверка                                 |
| `scripts/hash-opencode-prompts.mts`      |    27 | хеши агентов и команд                                     |
| `scripts/hash-opencode-skills.mts`       |    29 | хеши скиллов                                              |
| `.github/workflows/ci.yml`               |    63 | CI + job `opencode-contract`                              |

## 4. Роли

Модели закреплены через глобальные алиасы:

| Роль                   | Модель                     | Режим            | Назначение                                                       |
| ---------------------- | -------------------------- | ---------------- | ---------------------------------------------------------------- |
| `backend-orchestrator` | `opencode/planner#high`    | primary, default | фазы, плоское делегирование, human gates, bounded retry, handoff |
| `backend-plan`         | `opencode/planner#high`    | subagent         | анализ DDD/Prisma/migration рисков; без делегирования и правок   |
| `backend-build`        | `opencode/implementer#low` | subagent         | реализация NestJS/Prisma, тесты, безопасные локальные проверки   |
| `reviewer`             | `opencode/reviewer#high`   | subagent         | read-only ревью DDD-границ, Prisma, RFC 7807, безопасности       |
| `tester`               | `opencode/tester#low`      | subagent         | read-only проверки без e2e, миграций и мутаций файлов            |

`backend-orchestrator` запрещает `edit/shell *`, запрещает `subagent *` и явно разрешает ровно четырёх воркеров: `backend-plan`, `backend-build`, `reviewer`, `tester`. Worker'ы (`backend-plan`, `backend-build`, `reviewer`, `tester`) запрещают `subagent *`; `reviewer` и `tester` дополнительно запрещают `edit *`.

Порядок фаз: `intake → notes → plan → human gate → build → reviewer‖tester → merge → bounded retry (≤2) → handoff`. `reviewer` и `tester` dispatch-ятся в одном turn. Состояние и заметки — только в `~/.opencode/orchestration/*`, никаких state-file в репозитории.

## 5. Политики безопасности (все роли)

Запрещено на уровне разрешений:

- `read`/`edit`: `.env`, `.env.*`, `**/secrets/**`, `**/*.key`, `**/*.pem`; разрешён только `read: .env.example`;
- `edit`: `.git/**`, `src/generated/**`, `.opencode/**`, `config/opencode-contract.json`, `.github/workflows/release.yml`, `prisma/migrations/**/*.sql`;
- `shell`: `git push*`, force/reset/clean/rebase/amend, `gh *`, `npm publish*`, `docker push*`, `prisma migrate reset`, `prisma db push*`, `restore-db.sh`, `pg_restore`, `pkill`, `killall`, `docker compose down*`.

`backend-build` дополнительно не может редактировать `.github/workflows/release.yml` и сгенерированные Prisma-файлы. `tester` не может запускать `test:e2e`, `validate`, `migrate:*`, `seed:admin` — они требуют Postgres или меняют состояние.

## 6. Команды

`backend-run`, `typecheck`, `lint`, `test`, `prisma-check`, `validate`, `review`, `verify`, `migrate`, `seed`.

- `backend-run` — точка входа полного workflow; привязана к `backend-orchestrator`, `subagent: false`.
- Read-only: `typecheck`, `lint`, `test`, `prisma-check`, `review`, `verify`.
- `validate` полный (`type-check → lint → format:check → test → test:e2e → build`) запускается только человеком: содержит e2e против реальной БД.
- `migrate` и `seed` мутируют БД — всегда требуют явного одобрения человека.
- `review` и `verify` используют `subagent: true`; `backend-run` явно использует `subagent: false`.

## 7. Скиллы

`backend-api-contracts`, `backend-security`, `backend-testing`, `nestjs-ddd`, `prisma-guard`, `read-only-review`, `opencode-config-closeout`.

Устаревшие формулировки исправлены: удалён хардкод `D:\Dev\projects\resume\backend`; несуществующий `npm run prisma:migrate deploy` заменён на `npx prisma migrate deploy`.

## 8. Контракт и проверяльщик

`config/opencode-contract.json` (version 2) содержит точные множества агентов/команд/скиллов, их описания, модели, mode/steps, упорядоченные permissions, prompt-хеши, `forbidden_top_level_keys` и `expected_sources`.

`scripts/check-opencode-contract.mts`:

- сверяет `files` (точное чтение frontmatter + хешей) и `dynamic` (`opencode debug agents`);
- требует `$schema = https://opencode.ai/config.json`, отвергает V1 `reference` и массив `references`;
- отвергает устаревшие ключи агентов `tools`/`temperature`/`permission` и мёртвые действия `lsp`/`doom_loop`;
- проверяет backend-инварианты: роли, биндинги команд, форму правил, секретные deny, запрет делегирования у worker'ов, запрет e2e у tester;
- дополнительно проверяет топологию оркестратора: `edit/shell/subagent * deny` и ровно четыре разрешённые цели делегирования; `backend-plan` не имеет права делегировать;
- инварианты помечены `// @invariant:<key>`; глобальный чекер сравнивает только общие маркеры, backend-only keys не вызывают drift;
- `--self-test` → `self-test: 13 fixtures passed`.

Генератор контракта умеет читать вложенные `.opencode/skills/*/SKILL.md`, булево поле `subagent` (включая `false`) и берёт `default_agent` из root `opencode.json`.

## 9. Doctor

`npm run opencode:doctor` — 8 read-only шагов:

1. self-test проекта;
2. полный контракт;
3. self-test глобального чекера;
4. статическая проверка глобального профиля;
5. `npx prisma validate`;
6. `npm run type-check`;
7. `npm run lint`;
8. `git diff --check`.

Итог: `opencode doctor: 8/8 steps passed`. В отличие от frontend, здесь нет Stylelint, SCSS-базelines и public-API проверки — для NestJS/Prisma они не применимы.

## 10. CI

В `.github/workflows/ci.yml` добавлен job `opencode-contract`: checkout, setup-node по `.node-version`, `npm ci`, установка OpenCode V2 с пином `curl -fsSL https://opencode.ai/v2/install | bash -s -- --version 2.2.6`, `npm run check:opencode-contract`. Существующий job `validate` по-прежнему поднимает Postgres 17 и прогоняет полный пайплайн. Тот же пин проверяет глобальный `check-config.mjs`, а портативный setup при необходимости сам установит `2.2.6`.

## 11. Верификация

Все проверки exit 0:

- `self-test: 13 fixtures passed`;
- `contract OK: 5 agents, 10 commands, 7 skills` (источник: файлы + `opencode debug agents`);
- `opencode doctor: 8/8 steps passed`;
- `lint`, `format:check`, `type-check`, `npm test`, `npx prisma validate`, `git diff --check`;
- глобальный `check-config.mjs --self-test` → `12 fixtures passed`, static-проверки обоих профилей зелёные.

## 12. Ограничения

1. Локально Node 26, в CI Node 24.13.1 — проверено на обоих уровнях конфигурация не зависит от версии.
2. `test:e2e` и `validate` не разрешены агентам: требуют реальный Postgres и могут изменить тестовую БД.
3. Глобальные профили по-прежнему machine-specific; portability достигнута лишь для `references` через `~/.local/share/opencode-references/*`.
4. Диагностический baseline не создан: в backend нет шумного SCSS/токен-анализатора, который нужно было бы grandfather.
5. Snapshot-ветка `snapshot/backend-current-2026-12-06` оставлена локально как страховка.
6. Порядок фаз и human gates остаются prompt-level; machine-enforced пока только deny-правила и топология делегирования.
7. Параллельность `reviewer`/`tester` формулируется как dispatch в одном turn; строгое доказательство одновременности отсутствует.

## 13. Команды воспроизведения

```bash
npm run opencode:contract:selftest   # self-test: 13 fixtures passed
npm run check:opencode-contract      # contract OK: 5 agents, 10 commands, 7 skills
npm run opencode:doctor              # opencode doctor: 8/8 steps passed
node /mnt/c/Users/Konstantine/opencode-config/shared/scripts/check-config.mjs --self-test  # 12 fixtures passed
npm run opencode:contract:generate   # только человек, после правок frontmatter
npm run opencode:hashes              # пересчёт хешей агентов/команд/скиллов
```
