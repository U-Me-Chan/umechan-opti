import { logger } from "../core/logger";

/**
 * Nest-style lifecycle hooks for app modules.
 * `onInit` runs in registration order during bootstrap; `onShutdown` runs in
 * reverse order, and one failing hook never blocks the remaining ones.
 */
export interface AppLifecycle {
  onInit?(): void | Promise<void>;
  onShutdown?(): void | Promise<void>;
}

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
}