/**
 * Resolves the base URL for EPDS API requests depending on the execution
 * context:
 *
 * - Browser: always the public address (`NEXT_PUBLIC_EPDS_API`, inlined into
 *   the client bundle at build time). The internal network address is not
 *   reachable from the client, so it is never used here.
 * - SSR (Node): the internal network address (`EPDS_API_INTERNAL_URL`) when
 *   configured, so server-side fetches stay on the private network instead of
 *   hairpinning through the public reverse proxy. Falls back to the public
 *   address when unset (e.g. local development without docker).
 */
export type EpdsBaseUrlInput = {
  isServer: boolean;
  internalUrl?: string;
  publicUrl?: string;
};

export const resolveEpdsBaseUrl = ({
  isServer,
  internalUrl,
  publicUrl,
}: EpdsBaseUrlInput): string | undefined => {
  if (!isServer) {
    return publicUrl;
  }
  // Empty string counts as "not configured".
  return internalUrl || publicUrl;
};