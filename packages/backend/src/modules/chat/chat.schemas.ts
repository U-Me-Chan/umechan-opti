import { jsonSchema, nonNegativeIntString } from "../../core/validation";

export const chatThreadsQuerySchema = jsonSchema({
  profileToken: { type: "string" },
  offset: nonNegativeIntString,
  limit: nonNegativeIntString,
});

export const identifyBodySchema = jsonSchema({
  passphrase: { type: "string", maxLength: 1024 },
});