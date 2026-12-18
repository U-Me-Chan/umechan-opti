import "@test/support/env";
import createFastify, { type FastifyInstance } from "fastify";
import { bindUtilRoutes } from "@/modules/util/util.routes";
import { MetricsService } from "@/modules/util/metrics.service";
import { ForceSyncBusyError, ForceSyncUnavailableError } from "@/ipc/client";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

describe("util routes", () => {
  describe("force_sync via requestForceSync", () => {
    let fastify: FastifyInstance;
    const delegated: number[] = [];

    before(async () => {
      fastify = createFastify();
      bindUtilRoutes(fastify, {
        requestForceSync: async (threadId) => {
          delegated.push(threadId);
        },
      }, new MetricsService());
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

    it("skips sync for empty or invalid thread ids", async () => {
      const empty = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: {},
      });
      assert.equal(empty.statusCode, 200);
      assert.equal((empty.json() as { ok: boolean }).ok, true);

      const invalid = await fastify.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: "abc" },
      });
      assert.equal(invalid.statusCode, 200);
      assert.deepEqual(delegated, [42, 77]);
    });

    it("returns 500 when the sync process reports an error", async () => {
      const failing = createFastify();
      bindUtilRoutes(failing, {
        requestForceSync: async () => {
          throw new Error("sync exploded");
        },
      }, new MetricsService());
      await failing.ready();

      const res = await failing.inject({
        method: "POST",
        url: "/api/v2/util/force_sync",
        payload: { thread_id: 1 },
      });
      assert.equal(res.statusCode, 500);
      assert.equal((res.json() as { ok: boolean }).ok, false);
      await failing.close();
    });
  });

  describe("force_sync without sync", () => {
    it("returns 503 when no syncService and no requestForceSync", async () => {
      const fastify = createFastify();
      bindUtilRoutes(fastify, {}, new MetricsService());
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
      bindUtilRoutes(fastify, {
        requestForceSync: async (threadId) => {
          calls.push(threadId);
        },
      }, new MetricsService());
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
      bindUtilRoutes(fastify, {
        requestForceSync: async () => {
          throw new ForceSyncUnavailableError("ECONNREFUSED");
        },
      }, new MetricsService());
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
      bindUtilRoutes(fastify, {
        requestForceSync: async () => {
          throw new ForceSyncBusyError();
        },
      }, new MetricsService());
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

  describe("la", () => {
    it("returns load average formatted string", async () => {
      const fastify = createFastify();
      bindUtilRoutes(fastify, {}, new MetricsService());
      await fastify.ready();

      const res = await fastify.inject({ method: "GET", url: "/api/v2/util/la" });
      assert.equal(res.statusCode, 200);
      const body = res.json<{ la: string }>();
      assert.match(body.la, /^\d+\.\d+$/);
      await fastify.close();
    });
  });

  describe("metrics", () => {
    it("hides metrics without password and counts requests", async () => {
      const fastify = createFastify();
      bindUtilRoutes(fastify, {}, new MetricsService());
      await fastify.ready();

      const unauthorized = await fastify.inject({ method: "GET", url: "/metrics" });
      assert.equal(unauthorized.statusCode, 404);

      // generate some traffic
      await fastify.inject({ method: "GET", url: "/api/v2/util/la" });
      await fastify.inject({ method: "GET", url: "/api/v2/util/la" });

      const authorized = await fastify.inject({
        method: "GET",
        url: "/metrics",
        headers: { authorization: process.env.METRICS_PASSWORD ?? "" },
      });
      assert.equal(authorized.statusCode, 200);
      assert.match(String(authorized.headers["content-type"]), /text\/plain/);
      assert.match(authorized.body, /epds_http_requests/);
      const match = authorized.body.match(/epds_http_requests (\d+)/);
      assert.ok(match);
      assert.ok(Number(match[1]) >= 2, "request counter should count prior requests");

      // counter resets after each scrape
      const second = await fastify.inject({
        method: "GET",
        url: "/metrics",
        headers: { authorization: process.env.METRICS_PASSWORD ?? "" },
      });
      assert.match(second.body, /epds_http_requests 0\b/);

      await fastify.close();
    });
  });
});
