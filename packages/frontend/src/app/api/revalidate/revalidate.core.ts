import { timingSafeEqual } from "node:crypto";

/**
 * Timing-safe secret comparison for the /api/revalidate webhook.
 *
 * Returns false when either secret is missing or when the provided secret does
 * not match the expected one. The length guard is required because
 * timingSafeEqual throws on buffers of differing length; a length mismatch is
 * treated as "not authorized" rather than an error.
 */
export function checkRevalidateAuth(
  providedSecret: string | undefined,
  expectedSecret: string | undefined,
): boolean {
  if (!expectedSecret || !providedSecret) return false;
  const provided = Buffer.from(providedSecret);
  const expected = Buffer.from(expectedSecret);
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}

/**
 * Validates the webhook body and extracts the cache tags to revalidate.
 *
 * Returns null when the body is malformed (not an object, `tags` missing or not
 * an array, or any tag not a non-empty string) so the caller can answer 400.
 * An empty `tags` array is accepted and returned as-is.
 */
export function extractRevalidateTags(body: unknown): string[] | null {
  if (typeof body !== "object" || body === null) return null;
  const tags = (body as { tags?: unknown }).tags;
  if (!Array.isArray(tags)) return null;
  const result: string[] = [];
  for (const tag of tags) {
    if (typeof tag !== "string" || tag.length === 0) return null;
    result.push(tag);
  }
  return result;
}