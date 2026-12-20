import { afterEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createRevalidateWebhook } from "@/modules/util/revalidateWebhook";
import type { RevalidateWebhookDeps } from "@/modules/util/util.types";

const URL = "http://frontend.test:3040/api/revalidate";
const SECRET = "s3cret-token";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

type FetchCall = { url: string; init: RequestInit };

describe("createRevalidateWebhook", () => {
  /** Swap global.fetch for a recording stub; the afterEach hook restores it. */
  const installFetch = (
    responder: (call: FetchCall) => { ok: boolean; status?: number } | Promise<{ ok: boolean; status?: number }>,
  ): FetchCall[] => {
    const calls: FetchCall[] = [];
    globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
      const call: FetchCall = { url: String(input), init: (init ?? {}) as RequestInit };
      calls.push(call);
      return (await responder(call)) as Response;
    }) as typeof fetch;
    return calls;
  };

  const stubRepos = (boardId: number | null, tag: string | null): RevalidateWebhookDeps =>
    ({
      posts: { getBoardIdById: async () => boardId },
      boards: { findById: async (id: number) => (tag === null ? null : { id, tag }) },
    }) as unknown as RevalidateWebhookDeps;

  const sentTags = (call: FetchCall): unknown => JSON.parse(String(call.init.body));

  test("posts the thread and board tags signed with the shared secret", async () => {
    const calls = installFetch(() => ({ ok: true }));
    const webhook = createRevalidateWebhook({ ...stubRepos(7, "gdn"), url: URL, secret: SECRET });

    await webhook(31201);

    assert.equal(calls.length, 1);
    const { url, init } = calls[0];
    assert.equal(url, URL);
    assert.equal(init.method, "POST");
    const headers = init.headers as Record<string, string>;
    assert.equal(headers["x-revalidate-secret"], SECRET);
    assert.deepEqual(sentTags(calls[0]), { tags: ["thread:31201", "board:gdn"] });
  });

  test("sends only the thread tag when the board cannot be resolved", async () => {
    const calls = installFetch(() => ({ ok: true }));
    const webhook = createRevalidateWebhook({ ...stubRepos(null, null), url: URL, secret: SECRET });

    await webhook(31201);

    assert.equal(calls.length, 1);
    assert.deepEqual(sentTags(calls[0]), { tags: ["thread:31201"] });
  });

  test("swallows a non-2xx frontend response", async () => {
    const calls = installFetch(() => ({ ok: false, status: 500 }));
    const webhook = createRevalidateWebhook({ ...stubRepos(7, "gdn"), url: URL, secret: SECRET });

    await webhook(31201); // must not throw

    assert.equal(calls.length, 1);
  });

  test("swallows network errors", async () => {
    installFetch(() => {
      throw new Error("ECONNREFUSED");
    });
    const webhook = createRevalidateWebhook({ ...stubRepos(7, "gdn"), url: URL, secret: SECRET });

    await webhook(31201); // must not throw
  });

  test("is a no-op when the url or the secret is not configured", async () => {
    const calls = installFetch(() => ({ ok: true }));

    await createRevalidateWebhook({ ...stubRepos(7, "gdn"), url: "", secret: SECRET })(31201);
    await createRevalidateWebhook({ ...stubRepos(7, "gdn"), url: URL, secret: "" })(31201);

    assert.equal(calls.length, 0);
  });
});
