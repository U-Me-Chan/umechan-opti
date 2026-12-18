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
}
