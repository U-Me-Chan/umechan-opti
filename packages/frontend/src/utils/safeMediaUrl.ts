/**
 * Allow only http(s) media URLs (and same-origin relative paths).
 * Rejects javascript:, data:, and other unexpected schemes before they
 * reach <img>/<video> src.
 */
export const safeMediaUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
};

/** Private-board media is served only with the intentional unmod backdoor. */
export const withUnmodMediaUrl = (url: string, unmod: boolean): string => {
  if (!unmod) return url;
  try {
    const parsed = new URL(url, "http://local.invalid");
    if (!parsed.pathname.includes("/v2/media/")) return url;
    parsed.searchParams.set("unmod", "true");
    if (url.startsWith("/") && !url.startsWith("//")) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return parsed.toString();
  } catch {
    return url;
  }
};

export const resolveMediaUrl = (url: string | null | undefined, unmod = false): string | null => {
  const safe = safeMediaUrl(url);
  if (!safe) return null;
  return withUnmodMediaUrl(safe, unmod);
};
