/**
 * Zero-dep JSON Schema (AJV) primitives shared by route modules.
 * Querystring/params arrive as strings, so numeric fields are validated
 * with patterns instead of type coercion: this rejects "abc", "-1", "1.5"
 * with a 400 instead of silently producing NaN / negative SQL offsets.
 */
export const nonNegativeIntString = { type: "string", pattern: "^[0-9]+$" };
export const positiveIntString = { type: "string", pattern: "^[1-9][0-9]*$" };

/**
 * Regex matching every integer in [0, max] without leading zeros.
 * Built digit-by-digit: shorter-width alternatives, then prefix
 * alternatives constrained by each digit of max, then max itself.
 */
const intRangePattern = (max: number): string => {
  if (!Number.isInteger(max) || max < 0) {
    throw new Error(`intRangePattern: max must be a non-negative integer, got ${max}`);
  }
  const digits = String(max);
  const len = digits.length;
  const alternatives = ["0"];
  if (len > 1) alternatives.push(`[1-9][0-9]{0,${len - 2}}`); // 1..(10^(len-1) - 1)
  for (let i = 0; i < len; i++) {
    const digit = Number(digits[i]);
    const low = i === 0 ? 1 : 0; // no leading zeros on the first digit
    if (digit > low) {
      alternatives.push(`${digits.slice(0, i)}[${low}-${digit - 1}][0-9]{${len - i - 1}}`);
    }
  }
  alternatives.push(digits);
  return `^(?:${alternatives.join("|")})$`;
};

/**
 * Non-negative integer string bounded by `max` (inclusive). Use for
 * pagination `limit` / page-size params: an unbounded value would flow
 * straight into SQL LIMIT/OFFSET and allow absurd queries.
 */
export const boundedIntString = (max: number) => ({
  type: "string" as const,
  pattern: intRangePattern(max),
});

/** Pagination cap shared by boards/chat list routes. */
export const MAX_PAGE_LIMIT = 500;

/** Board tag param: any non-empty bounded string (tags are slugs, not ints). */
export const boardTagSchema = { type: "string", minLength: 1, maxLength: 64 };

export const jsonSchema = (props: Record<string, unknown>) => ({
  type: "object",
  properties: props,
});
