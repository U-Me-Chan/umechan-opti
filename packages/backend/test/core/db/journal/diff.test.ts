import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { diffColumns, snapshotColumns } from "@/core/db/journal/diff";

describe("journal: diffColumns", () => {
  it("returns null when nothing changed", () => {
    const existing = { boardId: 1, message: "hi", subject: "s" };
    const next = { boardId: 1, message: "hi", subject: "s" };
    assert.equal(diffColumns(existing, next, ["boardId", "message", "subject"]), null);
  });

  it("reports only the changed column with old and new values", () => {
    const existing = { boardId: 5, message: "same", subject: "same" };
    const next = { boardId: 1, message: "same", subject: "same" };
    assert.deepEqual(diffColumns(existing, next, ["boardId", "message", "subject"]), {
      boardId: { old: 5, new: 1 },
    });
  });

  it("reports several changed columns at once", () => {
    const existing = { boardId: 5, message: "a", subject: "x", isSticky: false };
    const next = { boardId: 1, message: "b", subject: "x", isSticky: true };
    assert.deepEqual(diffColumns(existing, next, ["boardId", "message", "subject", "isSticky"]), {
      boardId: { old: 5, new: 1 },
      message: { old: "a", new: "b" },
      isSticky: { old: false, new: true },
    });
  });

  it("treats null and undefined as the same empty value", () => {
    const existing = { parentId: null, subject: "" };
    const next = { parentId: undefined, subject: "" };
    assert.equal(diffColumns(existing, next, ["parentId", "subject"]), null);
  });

  it("captures a null -> value transition", () => {
    const existing = { parentId: null };
    const next = { parentId: 42 };
    assert.deepEqual(diffColumns(existing, next, ["parentId"]), {
      parentId: { old: null, new: 42 },
    });
  });

  it("keeps falsy values (0, empty string, false) as real values", () => {
    const existing = { count: 0, label: "", flag: false };
    const next = { count: 1, label: "x", flag: false };
    assert.deepEqual(diffColumns(existing, next, ["count", "label", "flag"]), {
      count: { old: 0, new: 1 },
      label: { old: "", new: "x" },
    });
  });
});

describe("journal: snapshotColumns", () => {
  it("captures old-only values for every column (DELETE case)", () => {
    const row = {
      urlOrigin: "https://x/a.png",
      urlPreview: "https://x/t.png",
      mediaType: "image",
      postId: 7,
    };
    assert.deepEqual(
      snapshotColumns(row, ["urlOrigin", "urlPreview", "mediaType", "postId"]),
      {
        urlOrigin: { old: "https://x/a.png" },
        urlPreview: { old: "https://x/t.png" },
        mediaType: { old: "image" },
        postId: { old: 7 },
      },
    );
  });

  it("normalizes missing columns to null", () => {
    const row = { urlOrigin: null };
    assert.deepEqual(snapshotColumns(row, ["urlOrigin", "missing"]), {
      urlOrigin: { old: null },
      missing: { old: null },
    });
  });
});
