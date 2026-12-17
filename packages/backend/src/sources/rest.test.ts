import "../test-support/env";
import createFastify, { type FastifyInstance } from "fastify";
import { createRestSource } from "./rest";
import type { ResponseBoard } from "../types/responseBoardsList";
import type { ResponsePost } from "../types/responseThreadsList";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";

const boards: ResponseBoard[] = [
  { id: 1, tag: "tech", name: "Tech", is_public: true },
  { id: 2, tag: "ignored", name: "Ignored", is_public: true },
];

const threadIndex: ResponsePost[] = [
  {
    id: 100,
    board_id: 1,
    poster: "anon",
    is_verify: false,
    message: "op",
    truncated_message: "op",
    subject: "subj",
    timestamp: 1,
    parent_id: null,
    updated_at: 10,
    replies: [],
  },
];

const fullThread: ResponsePost = {
  ...threadIndex[0],
  replies: [
    {
      id: 101,
      board_id: 1,
      poster: "replier",
      is_verify: false,
      message: "reply",
      truncated_message: "reply",
      subject: "",
      timestamp: 2,
      parent_id: 100,
      updated_at: 11,
      replies: [],
    },
  ],
};

describe("rest source", () => {
  let fastify: FastifyInstance;
  let baseUrl: string;
  const requests: Array<{ url: string; query: Record<string, string> }> = [];

  before(async () => {
    fastify = createFastify();

    fastify.get("/v2/board", async (_request, reply) => {
      requests.push({ url: "/v2/board", query: _request.query as Record<string, string> });
      return reply.send({ payload: { boards } });
    });

    fastify.get("/v2/board/:tag", async (request, reply) => {
      const { tag } = request.params as { tag: string };
      requests.push({ url: `/v2/board/${tag}`, query: request.query as Record<string, string> });
      if (tag === "ignored") {
        return reply.send({ payload: { posts: [{ id: 999 }] } });
      }
      return reply.send({ payload: { posts: threadIndex } });
    });

    fastify.get("/v2/post/:postId", async (request, reply) => {
      const { postId } = request.params as { postId: string };
      requests.push({ url: `/v2/post/${postId}`, query: {} });
      if (postId !== "100") {
        return reply.code(404).send({ error: "not found" });
      }
      return reply.send({ payload: { thread_data: fullThread } });
    });

    await fastify.listen({ port: 0, host: "127.0.0.1" });
    const address = fastify.server.address();
    if (!address || typeof address === "string") {
      throw new Error("failed to bind test server");
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await fastify.close();
  });

  it("getBoardsList unwraps payload and passes limit", async () => {
    const source = createRestSource({ baseUrl });
    const result = await source.getBoardsList();
    assert.deepEqual(result, boards);

    const last = requests.at(-1);
    assert.ok(last);
    assert.equal(last.query.limit, "10");
  });

  it("getThreadsList fetches board index with no_board_list", async () => {
    const source = createRestSource({ baseUrl });
    const result = await source.getThreadsList({ tag: "tech", offset: 0, limit: 20 });
    assert.equal(result.length, 1);
    assert.equal(result[0].id, 100);

    const last = requests.at(-1);
    assert.ok(last);
    assert.equal(last.query.no_board_list, "true");
  });

  it("getThreadsList skips ignored board tags without a request", async () => {
    const before = requests.length;
    const source = createRestSource({ baseUrl });
    const result = await source.getThreadsList({ tag: "ignored", offset: 0, limit: 20 });
    assert.deepEqual(result, []);
    assert.equal(requests.length, before);
  });

  it("getThreadPostsList unwraps thread_data", async () => {
    const source = createRestSource({ baseUrl });
    const result = await source.getThreadPostsList({ threadId: 100 });
    assert.equal(result.id, 100);
    assert.equal(result.replies.length, 1);
    assert.equal(result.replies[0].id, 101);
  });
});