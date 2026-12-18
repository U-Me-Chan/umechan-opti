import type { FastifyRequest } from "fastify";

/** Cookie carrying the chat profile token; shared by boards (unread counts) and chat routes. */
export const CHAT_COOKIE_NAME = "umechan_chat_profile";

export const readCookie = (cookieHeader: string | undefined, cookieName: string): string | null => {
  if (!cookieHeader) return null;
  const chunks = cookieHeader.split(";").map((item) => item.trim());
  for (const chunk of chunks) {
    const [key, ...rest] = chunk.split("=");
    if (key === cookieName) {
      try {
        return decodeURIComponent(rest.join("="));
      } catch {
        // Malformed percent-encoding in the cookie header: treat as no profile.
        return null;
      }
    }
  }
  return null;
};

/** Profile token from the chat cookie, falling back to an explicit query/body token. */
export const getProfileToken = (request: FastifyRequest, fallbackToken?: string): string => {
  const fromCookie = readCookie(request.headers.cookie, CHAT_COOKIE_NAME);
  if (fromCookie) return fromCookie;
  return String(fallbackToken ?? "");
};
