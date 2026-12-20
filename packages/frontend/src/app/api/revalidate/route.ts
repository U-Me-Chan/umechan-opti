import { revalidateTag } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { checkRevalidateAuth, extractRevalidateTags } from "./revalidate.core";

/**
 * On-demand cache invalidation webhook.
 *
 * The backend calls this (signed with the shared REVALIDATE_SECRET) right after
 * a force-sync lands fresh data, so the affected board/thread/feed pages
 * re-fetch from the API instead of serving a stale ISR cache until the TTL
 * expires. The 60s fetch TTL remains the fallback when this webhook never
 * arrives.
 */
export async function POST(request: NextRequest) {
  const providedSecret = request.headers.get("x-revalidate-secret") ?? undefined;
  if (!checkRevalidateAuth(providedSecret, process.env.REVALIDATE_SECRET)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "invalid JSON body" }, { status: 400 });
  }

  const tags = extractRevalidateTags(body);
  if (tags === null) {
    return NextResponse.json(
      { ok: false, error: "tags must be an array of non-empty strings" },
      { status: 400 },
    );
  }

  for (const tag of tags) {
    revalidateTag(tag, "max");
  }

  return NextResponse.json({ ok: true, revalidated: tags.length });
}