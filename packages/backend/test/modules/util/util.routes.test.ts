import "@test/support/env";
import createFastify, { type FastifyInstance } from "fastify";
import { bindUtilRoutes } from "@/modules/util/util.routes";
import { HealthService } from "@/modules/util/health.service";
import type { JournalRepository, UtilRouteDeps } from "@/modules/util/util.types";
import { ForceSyncBusyError, ForceSyncUnavailableError } from "@/ipc/client";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * Minimal health/journal stubs so the force_sync tests can bind every util
 * route through the single bindUtilRoutes entry point.
 */
const stubDeps = (sync: Partial<UtilRouteDeps> = {}): UtilRouteDeps => ({
  health: { check: async () => ({ ok: true, db: "up" }) } as unknown as HealthService,
  journal: { list: async () => ({ items: [], count: 0 }) } as unknown as JournalRepository,
  ...sync,
});

describe("util routes", () => {
  describe("force_sync via requestForceSync", () => {
    let fastify: FastifyInstance;
    const delegated: number[] = [];

    before(async () => {
      fastify = createFastify();
      bindUtilRoutes(
        fastify,
        stubDeps({
          requestForceSync: async (threadId) => {
            delegated.push(threadId);
          },
        }),
      );
      await fastify.ready();
    });

    after(async () => {
      await fastify.close();
    });

    it("delegates to requestForceSync for a valid thread id", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 42 },
      });
      assert.equal(res.statusCode, 200);
      assert.equal((res.json() as { ok: boolean }).ok, true);
      assert.deepEqual(delegated, [42]);
    });

    it("accepts string thread ids", async () => {
      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: "77" },
      });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(delegated, [42, 77]);
    });

    it("rejects empty or invalid thread ids", async () => {
      const empty = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: {},
      });
      assert.equal(empty.statusCode, 400);
      assert.equal((empty.json() as { ok: boolean }).ok, false);

      const invalid = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: "abc" },
      });
      assert.equal(invalid.statusCode, 400);
      assert.deepEqual(delegated, [42, 77]);
    });

    it("returns 500 when the sync process reports an error", async () => {
      const failing = createFastify();
      bindUtilRoutes(
        failing,
        stubDeps({
          requestForceSync: async () => {
            throw new Error("sync exploded");
          },
        }),
      );
      await failing.ready();

      const res = await failing.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 1 },
      });
      assert.equal(res.statusCode, 500);
      assert.equal((res.json() as { ok: boolean }).ok, false);
      assert.equal((res.json() as { error: string }).error, "internal server error");
      await failing.close();
    });
  });

  describe("force_sync without sync", () => {
    it("returns 503 when no requestForceSync is wired", async () => {
      const fastify = createFastify();
      bindUtilRoutes(fastify, stubDeps());
      await fastify.ready();

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 1 },
      });
      assert.equal(res.statusCode, 503);
      await fastify.close();
    });

    it("delegates to requestForceSync when provided", async () => {
      const calls: number[] = [];
      const fastify = createFastify();
      bindUtilRoutes(
        fastify,
        stubDeps({
          requestForceSync: async (threadId) => {
            calls.push(threadId);
          },
        }),
      );
      await fastify.ready();

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 9 },
      });
      assert.equal(res.statusCode, 200);
      assert.deepEqual(calls, [9]);
      await fastify.close();
    });

    it("returns 503 when the sync process is unreachable", async () => {
      const fastify = createFastify();
      bindUtilRoutes(
        fastify,
        stubDeps({
          requestForceSync: async () => {
            throw new ForceSyncUnavailableError("ECONNREFUSED");
          },
        }),
      );
      await fastify.ready();

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 9 },
      });
      assert.equal(res.statusCode, 503);
      const body = res.json<{ ok: boolean; error: string }>();
      assert.equal(body.ok, false);
      assert.equal(body.error, "sync is not available");
      await fastify.close();
    });

    it("returns 503 with Retry-After when the sync process reports busy", async () => {
      const fastify = createFastify();
      bindUtilRoutes(
        fastify,
        stubDeps({
          requestForceSync: async () => {
            throw new ForceSyncBusyError();
          },
        }),
      );
      await fastify.ready();

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 9 },
      });
      assert.equal(res.statusCode, 503);
      assert.equal(res.headers["retry-after"], "60");
      const body = res.json<{ ok: boolean; error: string }>();
      assert.equal(body.ok, false);
      assert.equal(body.error, "primary busy");
      await fastify.close();
    });
  });

  describe("force_sync revalidation webhook", () => {
    const buildFastify = async (
      notifyRevalidate?: (threadId: number) => Promise<void>,
    ): Promise<FastifyInstance> => {
      const fastify = createFastify();
      bindUtilRoutes(
        fastify,
        stubDeps({
          requestForceSync: async () => {},
          ...(notifyRevalidate ? { notifyRevalidate } : {}),
        }),
      );
      await fastify.ready();
      return fastify;
    };

    it("notifies the webhook with the synced thread id", async () => {
      const notified: number[] = [];
      const fastify = await buildFastify(async (threadId) => {
        notified.push(threadId);
      });

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 5 },
      });

      assert.equal(res.statusCode, 200);
      assert.deepEqual(notified, [5]);
      await fastify.close();
    });

    it("still answers ok when the webhook throws", async () => {
      const fastify = await buildFastify(async () => {
        throw new Error("frontend unreachable");
      });

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 5 },
      });

      assert.equal(res.statusCode, 200);
      assert.equal((res.json() as { ok: boolean }).ok, true);
      await fastify.close();
    });

    it("skips the webhook when the sync delegation fails", async () => {
      const notified: number[] = [];
      const fastify = createFastify();
      bindUtilRoutes(
        fastify,
        stubDeps({
          requestForceSync: async () => {
            throw new ForceSyncBusyError();
          },
          notifyRevalidate: async (threadId) => {
            notified.push(threadId);
          },
        }),
      );
      await fastify.ready();

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 5 },
      });

      assert.equal(res.statusCode, 503);
      assert.deepEqual(notified, []);
      await fastify.close();
    });

    it("skips the webhook for invalid thread ids", async () => {
      const notified: number[] = [];
      const fastify = await buildFastify(async (threadId) => {
        notified.push(threadId);
      });

      const res = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: "abc" },
      });

      assert.equal(res.statusCode, 400);
      assert.deepEqual(notified, []);
      await fastify.close();
    });
  });
});
