import { LifecycleRegistry } from "./lifecycle.abstract";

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
    this.lifecycle.registerShutdown(() => this.shutdown());
    await this.stoppedPromise;
  }
}
