import { logger } from "@/core/logger";
import type { AppLifecycle } from "./app.types";

export class LifecycleRegistry {
  private readonly members: AppLifecycle[] = [];

  register(member: AppLifecycle): void {
    this.members.push(member);
  }

  async initAll(): Promise<void> {
    for (const member of this.members) {
      await member.onInit?.();
    }
  }

  async shutdownAll(): Promise<void> {
    for (const member of [...this.members].reverse()) {
      try {
        await member.onShutdown?.();
      } catch (err) {
        logger.error(`Lifecycle onShutdown failed: ${err}`);
      }
    }
  }

  /**
   * Registers SIGTERM/SIGINT handlers that run `onShutdown` once and then exit.
   * Idempotent: repeated signals are ignored.
   */
  registerShutdown(onShutdown: () => Promise<void> | void): void {
    let shuttingDown = false;
    const handle = (signal: string) => {
      if (shuttingDown) return;
      shuttingDown = true;
      logger.info(`Received ${signal}, shutting down...`);
      Promise.resolve(onShutdown())
        .catch((err) => logger.error(`Error during shutdown: ${err}`))
        .finally(() => process.exit(0));
    };
    process.on("SIGTERM", () => handle("SIGTERM"));
    process.on("SIGINT", () => handle("SIGINT"));
  }
}
