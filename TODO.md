# TODO

Накопленные находки и предложения. Отсортированы по темам; внутри — по приоритету.
Правила игры: Node 22 (nvm), zero-dep политика, коммиты тематические и зелёные (build + test + lint).

---

## Бэкенд (`packages/backend`)

- [x] ~~**`pretest` guard: `rm -rf dist`.**~~ Закрыто частично: тесты переехали в
      `test/` (коммит `6e495fb`), и `pnpm test` всегда гоняет свежий `dist/test`.
      Полный guard всё ещё имеет смысл — добавить `"pretest": "rm -rf dist"`.
- [ ] **Ограничить `limit` сверху.** Сейчас `limit` в `boards.schemas.ts` /
      `chat.schemas.ts` — `nonNegativeIntString` без капа: `?limit=999999999`
      проходит валидацию. У upstream API капа нет вообще (400 при >100 на
      threads), у нас же это ещё и нагрузка на SQLite. Предложение: общий
      `boundedIntString(max)` в `core/validation`, cap для list-ручек
      (например, 100 — как у upstream, либо 500 с запасом; решить).
- [ ] **`force_sync` во время полного sync-цикла: честный `503`.** Primary держит
      `SyncLock` всю media-фазу → IPC-запрос висит до 120-секундного таймаута →
      клиент получает 500. Лучше сразу отвечать `503 primary busy` (или
      `Retry-After`), не дожидаясь таймаута. Точка: `app/roles.ts` / IPC-хендлер
      force_sync.
- [ ] **Тесты: покрыть то, что не покрыто.**
  - `modules/sync/` (createSyncService, processors processBoards/processPosts,
    getFullThreads) — есть только `sync.test.ts` уровня репозиториев;
  - `core/db/repositories/apis.ts`, `settings.ts` — без прямых тестов;
  - cluster IPC (force_sync round-trip) — проверялся вручную, стоит автоматизировать.
- [ ] **Trailing newline в файлах.** Дважды за сессию probe-правки ломали файлы,
      кончающиеся без `\n` (склейка строк). Включить core-eslint правило
      `eol-last` (zero-dep, не требует зависимостей) — тогда such files
      не появятся.
- [ ] **Pin Node-версии.** Нет `.nvmrc` и нет `engines` ни в одном package.json,
      при этом system Node ≥23 ломает `better-sqlite3`. Добавить `.nvmrc` (`22`)
      в корень и `engines: { "node": ">=22 <23" }` в backend package.json.
- [ ] **OpenAPI-доки (опционально, требует решения).** `@fastify/swagger` +
      `@fastify/swagger-ui` дадут живую документацию и валидацию из схем,
      которые уже есть. Нарушает zero-dep политику (2 dev-зависимости) —
      делать только с явного одобрения.

## Frontend (`packages/frontend`)

- [ ] **`/board/[tag]` → 500 на неизвестном борде.** API отвечает `200 {"item":null}`,
      страница SSR падает на `null.name`. Зафиксировано при локальном прогоне
      (`/board/no-such-board-xyz` → 500). Правильный слой — frontend:
      проверять `item === null` и отдавать `notFound()` (404). Альтернатива —
      менять wire-контракт бэкенда на честный 404, но это ломает legacy-формат
      (сейчас намеренно сохраняется).

## Docker / infra

- [ ] **Убрать мёртвый сервис `database` (mysql:8.3) из
      `infra/monorepo-docker/docker-compose.yml`.** Бэкенд работает на SQLite,
      контейнер mysql не нужен и раздут стек. Откладывалось как отдельный
      тематический коммит.
- [ ] **Медиа-зеркалирование медленное (~30 файлов/мин, 5.6 ГБ).** Не баг, но
      первичный syncdocker-стека идёт часами. Возможные шаги: поднять
      `FETCH_ENTITIES_MAX_PARALLEL_JOBS` только для media-фазы, логировать
      прогресс (N/M файлов) в primary. Решение — отдельно, после замеров.

## Репо / процессы

- [ ] **Запушить `origin/main`.** Локально опережает remote 4 коммита:
      `f129538` (types), `2a6dbef` (`@/` alias), `15bb2ba` (TODO.md),
      `6e495fb` (test/ tree).
- [ ] **CI отсутствует.** Нет `.github/`. Минимальный workflow (zero-dep для
      репо): Node 22 + pnpm → `pnpm install` → build shared → backend
      `build + lint + test` → frontend `build`. Один workflow-файл.

---

_Сгенерировано по итогам рефакторингов P2P-removal → Phases 0–8 → Variant B →
Docker-fixes → Variant C (types) → `@/` alias. Дата: 2026-12-18._