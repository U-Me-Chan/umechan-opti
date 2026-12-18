import type { Container } from "./container";
import type { DITokens } from "./tokens";

/**
 * Types of the DI layer (core/di). Single source of truth: logic files
 * here import from this module and never declare or export types.
 */

/** DI provider factory: receives the container, returns the instance. */
export type Provider<T> = (container: Container) => T | Promise<T>;

export type TokenName = (typeof DITokens)[keyof typeof DITokens];
