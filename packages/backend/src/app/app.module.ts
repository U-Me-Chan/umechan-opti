import { LifecycleRegistry, registerShutdown } from "./lifecycle";

/**
 * Startup story — the whole map in one place.
 *
 * The backend runs as TWO independent processes sharing one SQLite
 * database; they talk over a Unix domain socket (src/ipc/):
 *
 * api (src/api.ts → ApiAppModule, api.app.module.ts):
 *   guard DATABASE_URL → start (DI container + Fastify + route modules)
 *   → listen → graceful shutdown
 *   Serves REST only. force_sync requests are delegated to the sync
 *   process over the IPC socket (never blocks the event loop with sync).
 *
 * sync (src/sync.ts → SyncAppModule, sync.app.module.ts):
 *   guard DATABASE_URL → start (openDatabase with migrations →
 *   createSyncService → startForceSyncServer → sync loop)
 *   Owns ALL database writes from the upstream API.
 *
 * Both processes share one lifecycle contract (this base class):
 * `run()` = start → wire shutdown signals → wait → shutdown.
 *
 * Migration policy: both entries auto-migrate on first DB open (TypeORM
 * migrations are idempotent and lock-guarded); `pnpm run migrate` and the
 * Docker init service run them explicitly. SKIP_MIGRATIONS=1 disables
 * auto-migration (consumed via core/config).
 */

/**
 * Base class for the two process compositions (api / sync).
 *
 * Owns the shared lifecycle: the onInit/onShutdown registry, the
 * idempotent shutdown and the SIGTERM/SIGINT wiring. Subclasses implement
 * `start` (assemble and start: listen / background loop) and `stop`
 * (teardown of subclass resources).
 */
export abstract class AppModule {
  protected readonly lifecycle = new LifecycleRegistry();

  private shuttingDown = false;
  private resolveStopped!: () => void;
  private readonly stoppedPromise = new Promise<void>((resolve) => {
    this.resolveStopped = resolve;
  });

  /** Assemble the app and start it (listen / background loop). */
  abstract start(): Promise<void>;

  /** Teardown of subclass resources (called from `shutdown`). */
  abstract stop(): Promise<void>;

  /** Run lifecycle shutdown hooks (reverse order), then subclass teardown. */
  async shutdown(): Promise<void> {
    if (this.shuttingDown) {
      return;
    }
    this.shuttingDown = true;
    await this.lifecycle.shutdownAll();
    await this.stop();
    this.resolveStopped();
  }

  /**
   * Full process lifecycle: start, wire SIGTERM/SIGINT to a single
   * graceful shutdown, then wait until it completes. After the shutdown
   * handlers finish the process exits (see registerShutdown).
   */
  async run(): Promise<void> {
    await this.start();
    registerShutdown(() => this.shutdown());
    await this.stoppedPromise;
  }
}
