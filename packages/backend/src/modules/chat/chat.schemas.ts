import { MAX_PAGE_LIMIT, boundedIntString, jsonSchema, nonNegativeIntString } from "@/core/validation";

const unmodFlag = { type: "string", enum: ["true", "false"] };

export const chatThreadsQuerySchema = jsonSchema({
  offset: nonNegativeIntString,
  limit: boundedIntString(MAX_PAGE_LIMIT),
  unmod: unmodFlag,
});

export const chatUnmodQuerySchema = jsonSchema({
  unmod: unmodFlag,
});

export const identifyBodySchema = jsonSchema({
  passphrase: { type: "string", maxLength: 1024 },
});

export const hiddenBodySchema = jsonSchema({
  hidden: { type: "boolean" },
});

export const aliasBodySchema = jsonSchema({
  alias: { anyOf: [{ type: "string", maxLength: 128 }, { type: "null" }] },
});

export const folderNameBodySchema = jsonSchema({
  name: { type: "string", maxLength: 64 },
});

export const assignFolderBodySchema = jsonSchema({
  folderId: { anyOf: [{ type: "integer" }, { type: "null" }] },
});

export const ownPostBodySchema = jsonSchema({
  threadId: { type: "integer", minimum: 1 },
  postId: { type: "integer", minimum: 1 },
});
