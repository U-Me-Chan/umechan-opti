# TODO

Накопленные находки и предложения. Отсортированы по темам; внутри — по приоритету.
Правила игры: Node 22 (nvm), zero-dep политика, коммиты тематические и зелёные (build + test + lint).

---

## Бэкенд (`packages/backend`)

- [x] ~~**`pretest` guard: `rm -rf dist`.**~~ Закрыто (`8d2ee9d`).
- [x] ~~**Ограничить `limit` сверху.**~~ Закрыто (`9cf4c87`): общий
      `boundedIntString(MAX_PAGE_LIMIT)` в `core/validation`, cap 500 для
      `limit` и `thread_size` (boards) и `limit` (chat). Нюанс: паттерн
      отклоняет ведущие нули (`050` → 400) — строже legacy.
- [x] ~~**`force_sync` во время полного sync-цикла: честный `503`.**~~
      Закрыто (`0b53e38`): primary отвечает `busy` через 30 c grace-периода
      (`FORCE_SYNC_LOCK_WAIT_MS`), worker мапит `ForceSyncBusyError` в
      `503` + `Retry-After: 60` + `{ ok: false, error: "primary busy" }`.
- [x] ~~**Тесты: покрыть то, что не покрыто.**~~ Закрыто: `modules/sync/`
      и `settings.ts` оказались покрыты уже сейчас (`sync.test.ts`,
      `repositories.test.ts`); добавлены тесты `apis.ts` (`20a2e2f`, 13
      тестов) и cluster IPC force_sync (fake worker + mock timers,
      `0b53e38`). Round-trip через реальный `cluster.fork` не автоматизирован
      — покрыт юнит-уровень обеих сторон IPC.
- [x] ~~**Trailing newline в файлах.**~~ Закрыто (`8d2ee9d`): правило
      `eol-last` включено, хвосты проставлены в 62 файлах.
- [x] ~~**Pin Node-версии.**~~ Закрыто (`8d2ee9d`): `.nvmrc` (`22`) в корне и
      `engines: { "node": ">=22 <23" }` во всех package.json (root,
      backend, frontend, shared).
- [ ] **OpenAPI-доки (опционально, требует решения).** `@fastify/swagger` +
      `@fastify/swagger-ui` дадут живую документацию и валидацию из схем,
      которые уже есть. Нарушает zero-dep политику (2 dev-зависимости) —
      делать только с явного одобрения.

## Frontend (`packages/frontend`)

- [x] ~~**`/board/[tag]` → 500 на неизвестном борде.**~~ Закрыто (`db4065d`):
      `notFound()` на `item === null` на страницах борда и треда; типы
      `EpdsResponseBoard`/`EpdsResponseThread` в shared теперь честно
      nullable (как и есть на проводе).
- [ ] **`EpdsResponsePostById` тоже врёт про `null`.** `/v2/post/:id`
      отвечает `200 {item: serializePost(null)}` = `{item: null}`, а тип
      объявлен `{ item: EpdsPost }`. Фронтенд использует дженерик-хелпер
      `post<n>` в `api/epds.ts` — прежде чем менять тип, проверить всех
      консьюмеров (могут понадобиться guard'ы).
- [ ] **Семантика `thread_size` — проверить намеренность.**
      `threads.getByBoardTag`/`feed.getAll` берут `take(threadSize) ORDER BY
      id DESC` и реверсируют — т.е. возвращают **последние** N ответов,
      а не первые. Задокументировано в тестах (`apis.test.ts`), но если
      legacy-поведение было «первые N» — это баг.

## Docker / infra

- [x] ~~**Убрать мёртвый сервис `database` (mysql:8.3) из
      `infra/monorepo-docker/docker-compose.yml`.**~~ Закрыто (`2c32c07`):
      сервис, том `mysql_data` и `MYSQL_*` из `.env.example` удалены;
      проверено `docker compose config`.
- [ ] **Медиа-зеркалирование медленное (~30 файлов/мин, 5.6 ГБ).** Не баг, но
      первичный sync docker-стека идёт часами. Возможные шаги: поднять
      `FETCH_ENTITIES_MAX_PARALLEL_JOBS` только для media-фазы, логировать
      прогресс (N/M файлов) в primary. Решение — отдельно, после замеров.

## Репо / процессы

- [x] ~~**Запушить `origin/main`.**~~ Закрыто этим пушем: локально были
      не запушены `f129538`…`619b159` плюс новая серия `8d2ee9d`…`2c32c07`
      и коммит этого обновления TODO.
- [ ] **CI отсутствует — намеренно.** Нет `.github/`; по решению владельца
      CI в репо не делаем. Если когда-нибудь понадобится: минимальный workflow —
      Node 22 + pnpm → build shared → backend `build + lint + test` →
      frontend `build` (одним файлом, валидировать только локально).

---

_Сгенерировано по итогам рефакторингов P2P-removal → Phases 0–8 → Variant B →
Docker-fixes → Variant C (types) → `@/` alias → test/ tree → TODO-remediation
(`8d2ee9d`, `9cf4c87`, `0b53e38`, `20a2e2f`, `db4065d`, `2c32c07`).
Дата: 2026-12-18._