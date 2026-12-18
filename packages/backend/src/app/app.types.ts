import type { FastifyInstance } from "fastify";
import type { Container } from "@/core/di/container";
import type { LifecycleRegistry } from "./lifecycle";

/**
 * Types of the composition layer (app/). Single source of truth: logic
 * files here import from this module and never declare or export types.
 */

/** Nest-style lifecycle hooks for app modules. */
export interface AppLifecycle {
  onInit?(): void | Promise<void>;
  onShutdown?(): void | Promise<void>;
}

/** force_sync delegation to the sync process; omit when sync is unavailable. */
export type ApiServerSyncOptions = {
  requestForceSync?: (threadId: number) => Promise<void>;
};

export type AppModuleOptions = {
  listenPort: number;
  listenHost: string;
  /** force_sync delegation to the sync process (UDS IPC); omit if unreachable. */
  sync?: ApiServerSyncOptions;
};

export type AppModule = {
  fastify: FastifyInstance;
  container: Container;
  lifecycle: LifecycleRegistry;
  startListen: () => Promise<void>;
  /** Run lifecycle shutdown hooks (reverse order), then close the HTTP server. */
  shutdown: () => Promise<void>;
};

export type AppFlags = {
  noFullSync: boolean;
};
