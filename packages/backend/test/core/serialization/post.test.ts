import "@test/support/env";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { serializeMedia, serializePost, serializePosts } from "@/core/serialization/post";
import type { Media } from "@/core/db/entities/Media";
import type { Post } from "@/core/db/entities/Post";
import { EpdsPostMediaType } from "@umechan/shared";

const makeMedia = (overrides: Partial<Media> = {}): Media =>
  ({
    id: 1,
    syncId: "sync-1",
    urlOrigin: "https://example.com/orig.png",
    urlPreview: "https://example.com/prev.png",
    localPath: null,
    localPreviewPath: null,
    contentSha256: null,
    previewSha256: null,
    mediaType: "image",
    updatedAt: 0,
    postId: 100,
    ...overrides,
  }) as Media;

const makePost = (overrides: Partial<Post> = {}): Post =>
  ({
    id: 100,
    poster: "anonymous",
    posterVerified: false,
    subject: "subj",
    message: "msg",
    messageTruncated: "trunc",
    timestamp: 1700000000000,
    updatedAt: 1700000000001,
    boardId: 10,
    parentId: null,
    isSticky: false,
    isBlocked: false,
    ...overrides,
  }) as Post;

describe("serializers/post", () => {
  it("serializePost maps scalar fields", () => {
    const result = serializePost(makePost());
    assert.ok(result);
    assert.equal(result.id, 100);
    assert.equal(result.poster, "anonymous");
    assert.equal(result.subject, "subj");
    assert.equal(result.message, "msg");
    assert.equal(result.messageTruncated, "trunc");
    assert.equal(result.boardId, 10);
    assert.equal(result.parentId, null);
    assert.equal(result.isSticky, false);
    assert.equal(result.isBlocked, false);
  });

  it("serializePost maps nested board and parentId", () => {
    const post = makePost({
      parentId: 50,
      board: { id: 10, tag: "tech", name: "Tech", isPublic: true, updatedAt: 0 } as never,
    });
    const result = serializePost(post);
    assert.ok(result);
    assert.equal(result.parentId, 50);
    assert.equal(result.board.tag, "tech");
    assert.equal(result.board.name, "Tech");
  });

  it("serializePost recurses into replies", () => {
    const post = makePost({
      replies: [makePost({ id: 101, parentId: 100 }), makePost({ id: 102, parentId: 100 })],
    });
    const result = serializePost(post);
    assert.ok(result);
    assert.equal(result.replies?.length, 2);
    assert.equal(result.replies?.[0].id, 101);
    assert.equal(result.replies?.[1].id, 102);
  });

  it("serializePost returns null for nullish input", () => {
    assert.equal(serializePost(null), null);
    assert.equal(serializePost(undefined), null);
  });

  it("serializeMedia prefers local path via public media url", () => {
    const result = serializeMedia(makeMedia({ localPath: "media-data/100/pic.png", localPreviewPath: "media-data/100/pic-prev.png" }));
    assert.equal(result.urlOrigin, "http://localhost:3000/api/v2/media/100/pic.png");
    assert.equal(result.urlPreview, "http://localhost:3000/api/v2/media/100/pic-prev.png");
    assert.equal(result.mediaType, EpdsPostMediaType.PISSYKAKA_IMAGE);
    assert.equal(result.postId, 100);
  });

  it("serializeMedia falls back to origin urls", () => {
    const result = serializeMedia(makeMedia());
    assert.equal(result.urlOrigin, "https://example.com/orig.png");
    assert.equal(result.urlPreview, "https://example.com/prev.png");
  });

  it("serializeMedia maps media types", () => {
    assert.equal(serializeMedia(makeMedia({ mediaType: "youtube" })).mediaType, EpdsPostMediaType.YOUTUBE);
    assert.equal(serializeMedia(makeMedia({ mediaType: "video" })).mediaType, EpdsPostMediaType.VIDEO);
    assert.equal(serializeMedia(makeMedia({ mediaType: "image" })).mediaType, EpdsPostMediaType.PISSYKAKA_IMAGE);
    assert.equal(serializeMedia(makeMedia({ mediaType: "unknown-type" })).mediaType, EpdsPostMediaType.PISSYKAKA_IMAGE);
  });

  it("serializePosts filters nullish results", () => {
    const result = serializePosts([makePost({ id: 1 }), makePost({ id: 2 })]);
    assert.equal(result.length, 2);
    assert.deepEqual(
      result.map((item) => item.id),
      [1, 2],
    );
  });
});
