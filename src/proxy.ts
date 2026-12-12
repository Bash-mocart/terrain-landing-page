import { NextResponse, type NextRequest } from "next/server";
import { agentHandle } from "@/lib/agentHost";

// Agents' pages: one app serves every {handle}.terrain.realestate. The
// subdomain picks the agent; nginx passes the Host through unchanged.
// Only the page itself is rewritten; every other path on a subdomain is
// the normal site, so /agent/new and the share image keep working.
export function proxy(req: NextRequest) {
  const handle = agentHandle(req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  if (!handle) return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = `/agent/${handle}`;
  return NextResponse.rewrite(url);
}

export const config = { matcher: "/" };
