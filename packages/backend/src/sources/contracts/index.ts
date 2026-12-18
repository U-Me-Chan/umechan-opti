/**
 * Contracts of the upstream EPDS API (scheoble.xyz).
 * Single import point for everything the sync pipeline reads from
 * the outside world: `import type { ResponsePost } from "@/sources/contracts"`.
 */
export * from "./apiTemplate";
export * from "./responseBoardsList";
export * from "./responseThreadPostsList";
export * from "./responseThreadsList";
