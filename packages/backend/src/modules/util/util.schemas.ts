import {
  MAX_PAGE_LIMIT,
  boundedIntString,
  jsonSchema,
  nonNegativeIntString,
} from "@/core/validation";

/**
 * Querystring schema for the journal read endpoint. Every filter is optional;
 * an omitted filter is not applied. `op` is constrained to the operations the
 * journal records; pagination is bounded like the boards/chat list routes.
 */
export const journalQuerySchema = jsonSchema({
  table_name: { type: "string", minLength: 1, maxLength: 64 },
  op: { type: "string", enum: ["UPDATE", "DELETE"] },
  sync_run_id: { type: "string", minLength: 1, maxLength: 128 },
  record_key: { type: "string", minLength: 1, maxLength: 64 },
  created_from: nonNegativeIntString,
  created_to: nonNegativeIntString,
  offset: nonNegativeIntString,
  limit: boundedIntString(MAX_PAGE_LIMIT),
  exclude_updated_at: { type: "string", enum: ["true", "false"] },
});
