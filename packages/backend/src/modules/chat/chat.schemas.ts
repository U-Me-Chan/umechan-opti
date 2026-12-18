import { MAX_PAGE_LIMIT, boundedIntString, jsonSchema, nonNegativeIntString } from "@/core/validation";

export const chatThreadsQuerySchema = jsonSchema({
  profileToken: { type: "string" },
  offset: nonNegativeIntString,
  limit: boundedIntString(MAX_PAGE_LIMIT),
});

export const identifyBodySchema = jsonSchema({
  passphrase: { type: "string", maxLength: 1024 },
});
