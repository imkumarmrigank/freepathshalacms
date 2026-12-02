import { NextResponse } from "next/server";
import { buildId } from "@/lib/build-id";

export const dynamic = "force-dynamic";

/** The running build, and nothing else: no session or database needed. */
export function GET() {
  return NextResponse.json({ build: buildId() }, { headers: { "Cache-Control": "no-store" } });
}
