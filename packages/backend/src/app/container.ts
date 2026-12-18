/**
 * Minimal DI container (Nest-style, zero-dep).
 *
 * Providers are lazy factories that are resolved at most once and cached;
 * `resolve` is async because providers may be async (e.g. database
 * initialization). Concurrent resolves of the same token share one
 * instantiation; a failed instantiation is not cached and can be retried.
 */
export type Provider<T> = (container: Container) => T | Promise<T>;

export class Container {
  private readonly factories = new Map<string, Provider<unknown>>();
  private readonly resolved = new Map<string, Promise<unknown>>();

  provide<T>(token: string, factory: Provider<T>): this {
    if (this.factories.has(token)) {
      throw new Error(`Provider already registered for token "${token}"`);
    }
    this.factories.set(token, factory);
    return this;
  }

  has(token: string): boolean {
    return this.factories.has(token) || this.resolved.has(token);
  }

  async resolve<T>(token: string): Promise<T> {
    let pending = this.resolved.get(token);
    if (!pending) {
      const factory = this.factories.get(token);
      if (!factory) {
        throw new Error(`No provider registered for token "${token}"`);
      }
      pending = Promise.resolve(factory(this)).catch((err: unknown) => {
        // Do not cache failures: allow a retry after a transient error.
        this.resolved.delete(token);
        throw err;
      });
      this.resolved.set(token, pending);
    }
    return pending as Promise<T>;
  }

  /** Drop cached instances (useful in tests). */
  reset(): void {
    this.resolved.clear();
  }
}