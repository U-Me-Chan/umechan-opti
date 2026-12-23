import { timingSafeEqual } from "node:crypto";

/**
 * Constant-time string comparison for shared secrets.
 * Missing values and length mismatches fail closed.
 */
export const secretsEqual = (provided: string | undefined, expected: string | undefined): boolean => {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
};
