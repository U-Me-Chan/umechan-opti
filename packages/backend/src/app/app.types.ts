import type { FastifyInstance } from "fastify";
import type { CreateSyncServiceReturn } from "@/modules/sync";
import type { Container } from "./container";
import type { LifecycleRegistry } from "./lifecycle";
import type { Tokens } from "./tokens";

/**
 * Types of the composition layer (app/). Single source of truth: logic
 * files here import from this module and never declare or export types.
 */

/** DI provider factory: receives the container, returns the instance. */
export type Provider<T> = (container: Container) => T | Promise<T>;

/** Nest-style lifecycle hooks for app modules. */
export interface AppLifecycle {
  onInit?(): void | Promise<void>;
  onShutdown?(): void | Promise<void>;
}

export type ApiServerSyncOptions = {
  syncService?: CreateSyncServiceReturn;
  requestForceSync?: (threadId: number) => Promise<void>;
};

export type AppModuleOptions = {
  listenPort: number;
  listenHost: string;
  /** Sync service / force-sync delegation; omit for API-only workers. */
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
  noApiServer: boolean;
};

export type TokenName = (typeof Tokens)[keyof typeof Tokens];
