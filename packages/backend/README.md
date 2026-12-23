# epds (backend)

Бэкенд‑сервис для UMe‑chan:  
**синхронизатор базы** с внешним API pissykaka и **REST API** для фронтенда.

> Этот пакет — часть монорепы `umechan-opti`.  
> Общий обзор и инструкции см. в корневом [`README.md`](../../README.md).

---

## Возможности

- Периодическая синхронизация БД с внешним API:
  - полный начальный синк;
  - периодический full sync по `FULL_SYNC_INTERVAL_SECONDS`;
  - on-demand partial sync треда (`updatePartial` / `force_sync`).
- REST API для фронтенда:
  - список досок, тредов, фида;
  - данные по конкретному посту/треду;
  - утилитарные ручки (`/api/v2/util/force_sync`, `/api/v2/util/journal`) и health (`/api/v2/health`).
- Хранение данных в **SQLite** через **TypeORM** (драйвер `better-sqlite3`).

---

## Требования

- Node.js ≥ 20
- pnpm ≥ 8
- Доступ к API pissykaka (по умолчанию `https://scheoble.xyz/api`)

База данных — **SQLite** (файл по умолчанию `./data/dev.db` внутри пакета).

---

## Установка и запуск (через монорепу)

Использовать предпочтительно **из корня** репозитория:

```bash
# из корня monorepo
pnpm install          # установка зависимостей для всех пакетов

pnpm run build        # сборка shared + backend + frontend
pnpm run dev          # фронт + бэк одновременно
```

Для запуска только бэкенда:

```bash
# из корня
pnpm --filter epds run build
pnpm --filter epds run start
```

или из директории самого пакета:

```bash
cd packages/backend
pnpm run build
pnpm run start
```

---

## Конфигурация (`.env`)

Шаблон лежит в `packages/backend/.env.example`:

```bash
cd packages/backend
cp .env.example .env
```

Основные переменные:

- **PISSYKAKA_HOSTNAME**, **PISSYKAKA_API** — адрес внешнего API.
- **FULL_SYNC_INTERVAL_SECONDS** — интервал между периодическими full sync (сек).
- **FETCH_ENTITIES_FROM_API_BASE_LIMIT** — базовый лимит выборки сущностей из API.
- **FETCH_ENTITIES_MAX_PARALLEL_JOBS** — максимальное количество параллельных запросов.
- **DATABASE_URL** — строка подключения SQLite (по умолчанию `file:./dev.db`; относительные пути резолвятся от `packages/backend`, а не от CWD).
- **DEFAULT_LIMIT**, **DEFAULT_THREAD_SIZE** — дефолтные параметры выборок.
- **API_DEFAULT_LISTEN_PORT**, **API_DEFAULT_LISTEN_HOST** — порт/хост HTTP API.
- **MODERATION_SECRET_PASS** — секрет для модераторского функционала.
- **CHAT_PASSPHRASE_SALT** — соль для хеширования чат-паролей; обязательна при `NODE_ENV=production` (иначе API-процесс не стартует). Для уже существующих чат-профилей оставляйте то значение, которым они были захешированы; исторический дефолт — `umechan-chat`.
- **COOKIE_SECURE** — `1` для добавления флага `Secure` к чат-куке (при HTTPS за прокси). При `NODE_ENV=production` флаг ставится и без этой переменной.
- **CORS_ORIGINS** — список origin через запятую, которым разрешены credentialed-запросы. Пустое значение = localhost:3000/3040.
- **JOURNAL_SECRET** — секрет заголовка `x-journal-secret` для `GET /api/v2/util/journal`. Пустое значение закрывает журнал (401).
- **LOG_DEBUG** — `1` для отладочных логов.
- **SYNC_IPC_SOCKET** — путь Unix-сокета для IPC API ↔ sync
  (по умолчанию `/tmp/epds-sync.sock`; в Docker — внутри shared volume).

---

## Скрипты (`package.json`)

- **`pnpm run build`** — компиляция TypeScript в `dist/`.
- **`pnpm run start`** — сборка и запуск **API-процесса** (REST только) с чтением `.env`.
- **`pnpm run start:sync`** — сборка и запуск **sync-процесса** (full sync loop + force_sync IPC server).
- **`pnpm run start:no-full-sync`** — sync-процесс без initial/periodic full sync.
- **`pnpm run dev`** — `tsc --watch` + nodemon на оба процесса одновременно.
- **`pnpm run test`** — типизация + `node --test` по `dist`.
- **`pnpm run migrate`** — запуск миграций (через `core/db/cli.ts`).
- **`pnpm run migration:generate`** — генерация миграции на основе текущей схемы.
- **`pnpm run migration:create`** — создание пустой миграции.

---

## Как стартует бекенд

Два независимых процесса с общей SQLite. Новый человек читает `src/api.ts`
или `src/sync.ts` (guard `DATABASE_URL`, `--help` и `new XAppModule().run()`),
затем файл своего процесса — `src/app/api.app.module.ts` /
`src/app/sync.app.module.ts`, — и базовый класс `src/app/app.abstract.ts`
с общим контрактом жизненного цикла.

```text
API-процесс  (node dist/src/api.js)            Sync-процесс (node dist/src/sync.js)
  new ApiAppModule().run()                       new SyncAppModule().run()
  run() = start → сигналы → ждать → shutdown     (тот же контракт — базовый AppModule)
  start: Container → Fastify (CORS, error,       start: openDatabase (+migrations)
  404) → modules [boards, chat, media, util]     → createSyncService
  → lifecycle.initAll() → listen                 → ipc/server.ts (force_sync listener)
  force_sync → ipc/client.ts → UDS → sync        → sync loop (initial + periodic)
                                                 media-зеркалирование — часть лупа
```

Оба процесса живут по одному контракту жизненного цикла (базовый класс
`AppModule`): `run()` = `start()` → навешивание SIGTERM/SIGINT → ожидание →
`shutdown()` (идемпотентный: lifecycle-хуки в обратном порядке + `stop()`).

Миграции: оба процесса прогоняют их при старте идемпотентно
(`SKIP_MIGRATIONS=1` отключает); в Docker первый прогон делает
одноразовый сервис `backend-init`.

---

## Архитектура

Слои: **entry → composition root → modules → core**.

- **`api.ts` / `sync.ts`** — точки входа двух независимых процессов.
  API-процесс отдаёт REST и читает SQLite; sync-процесс выполняет
  full sync loop, зеркалит медиа и держит force_sync IPC server
  (Unix domain socket). SQLite одна на обоих; записи сериализует SyncLock.
- **`app/`** — composition root:
  - `app.abstract.ts` — базовый класс `AppModule`: общий контракт
    жизненного цикла обоих процессов (`run` = start → сигналы → ждать →
    shutdown), идемпотентный `shutdown`;
  - `api.app.module.ts` — `ApiAppModule`: DI-контейнер, Fastify (CORS,
    error handler, 404), регистрация модулей, listen;
  - `sync.app.module.ts` — `SyncAppModule`: открытие БД, syncService,
    force_sync IPC server, sync-луп (фоновый);
  - `lifecycle.abstract.ts` — `LifecycleRegistry` (хуки `onInit` /
    `onShutdown`, reverse order) + навешивание shutdown-сигналов;
  - `entrypoint.utils.ts` — общие хелперы точек входа (`DATABASE_URL`
    guard, `--help`, версия);
  - `app.types.ts` — типы слоя приложения (ApiAppOptions, SyncAppOptions,
    AppLifecycle, sync-опции).
- **`modules/<domain>/`** — доменные модули (`boards`, `chat`,
  `media`, `util`, `sync`). Паттерн: `<domain>.module.ts` — регистрация
  (provide сервисов в контейнер + bind routes), `<domain>.routes.ts` —
  тонкий HTTP-слой, `<domain>.service.ts` — бизнес-логика,
  `<domain>.schemas.ts` — AJV-схемы, `<domain>.types.ts` — все типы
  домена. Правила слоёв:
  routes → service → repository; доступ к чужому домену — только через
  его сервис/DI-токен; репозитории приватны для `core/db` (границы слоёв
  проверяет `scripts/check-boundaries.mjs` — eslint `no-restricted-imports`
  не матчит относительные импорты).
- **`core/`** — инфраструктура:
  - `config/`, `logger/`, `validation/`, `utils/`;
  - `di/` — DI-примитивы: ленивый контейнер на строковых токенах
    (`DITokens`), типы провайдеров (`di.types.ts`);
  - `db/` — TypeORM: entities, repositories, migrations, `db.module.ts`, `cli.ts`;
  - `media/` — хранение, хеши и приватность медиа;
  - `serialization/` — сериализация постов для API.
- **`sources/`** — клиент внешнего API (REST); `sources/contracts/` —
  DTO-контракты Scheoble API (единственная точка импорта: `sources/contracts`).
- **`ipc/`** — force_sync client/server поверх Unix domain socket
  (JSON Lines); `ipc.types.ts` — wire-типы слоя. SyncLock живёт в
  `core/utils/syncLock.ts` (общий примитив сериализации записей).
- **`test/`** — тесты, зеркалят структуру `src/` (`src/modules/chat/chat.service.ts`
  → `test/modules/chat/chat.routes.test.ts`); хелперы — `test/support/`
  (temp DB, env), импорт по алиасу `@test/*`. Тесты компилируются в
  `dist/test/`, прод-код в `dist/src/` (один tsconfig, `rootDir: "."`).

### Где живут типы (правило)

У каждого типа ровно одно легальное место:

1. **`core/db/entities/`** — TypeORM-сущности (персистентность);
2. **`<folder>/<folder>.types.ts`** — всё остальное: HTTP-запросы
   (`Req*`), query-формы сервисов, результат-типы (`ChatResult`,
   `MediaResolveResult`), контракты (`SyncSource`, `SyncedMediaItem`,
   `DbConnection`). Файлы: `modules/<domain>/<domain>.types.ts`,
   `core/db/db.types.ts`, `core/di/di.types.ts`, `core/media/media.types.ts`,
   `sources/types.ts`, `app/app.types.ts`, `ipc/ipc.types.ts`,
   `modules/sync/sync.types.ts`;
3. **`sources/contracts/`** — wire-форматы внешнего API.

Файлы с логикой (`*.routes.ts`, `*.service.ts`) типы **не объявляют и не
экспортируют** — только импортируют из `<domain>.types.ts`. Проверка
встроена в `scripts/check-boundaries.mjs` (правило `types-have-a-home`):
lint падает, если в routes/service появляется `type`/`interface` или если
возродит старая папка `src/types/`.

### Импорты: алиас `@/`

- `tsconfig.json` маппит `@/*` → `./src/*`. Кросс-каталожные импорты
  пишутся через алиас: `import { logger } from "@/core/logger"`.
  Same-directory импорты (`./x`) остаются относительными; импорты с
  `../` запрещены — правило `no-parent-relative-imports` в
  `scripts/check-boundaries.mjs`.
- Алиас — compile-time only: голый `node` его не резолвит. Поэтому
  `pnpm run build` = `tsc && node scripts/rewrite-aliases.mjs`: второй шаг
  переписывает `"@/..."` в `dist/` в относительные пути (idempotent;
  покрыт тестами `scripts/rewrite-aliases.test.mjs`). Шаг включён во все
  скрипты сборки/запуска (start, test, migrate, dev — в т.ч. в nodemon
  `--exec`, поэтому `tsc --watch` не ломает dev-режим).

Замечания:
- Ошибки чат-ручек отвечают в форме `{ error }` (не глобальный
  `{ ok: false, error }`) — wire-контракт сохранён намеренно.
- Валидация — встроенный AJV Fastify; числовые query/params проверяются
  через pattern-схемы (`core/validation`).
- `reflect-metadata` подключён: entities используют TypeORM-декораторы.

---

## Лицензия

См. поле `license` в `package.json` (WTFPL).
