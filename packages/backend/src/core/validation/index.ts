/**
 * Zero-dep JSON Schema (AJV) primitives shared by route modules.
 * Querystring/params arrive as strings, so numeric fields are validated
 * with patterns instead of type coercion: this rejects "abc", "-1", "1.5"
 * with a 400 instead of silently producing NaN / negative SQL offsets.
 */
export const nonNegativeIntString = { type: "string", pattern: "^[0-9]+$" };
export const positiveIntString = { type: "string", pattern: "^[1-9][0-9]*$" };

/** Board tag param: any non-empty bounded string (tags are slugs, not ints). */
export const boardTagSchema = { type: "string", minLength: 1, maxLength: 64 };

export const jsonSchema = (props: Record<string, unknown>) => ({
  type: "object",
  properties: props,
});