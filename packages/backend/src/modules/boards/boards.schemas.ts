import { jsonSchema, nonNegativeIntString } from "../../core/validation";

export const threadsQuerySchema = jsonSchema({
  unmod: { type: "string" },
  offset: nonNegativeIntString,
  limit: nonNegativeIntString,
  thread_size: nonNegativeIntString,
});