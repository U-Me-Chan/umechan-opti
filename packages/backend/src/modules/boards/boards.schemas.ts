import { MAX_PAGE_LIMIT, boundedIntString, jsonSchema, nonNegativeIntString } from "@/core/validation";

export const threadsQuerySchema = jsonSchema({
  unmod: { type: "string" },
  offset: nonNegativeIntString,
  limit: boundedIntString(MAX_PAGE_LIMIT),
  thread_size: boundedIntString(MAX_PAGE_LIMIT),
});
