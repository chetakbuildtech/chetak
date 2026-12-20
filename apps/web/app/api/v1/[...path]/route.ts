import { NextRequest } from "next/server";
import { handle } from "@/src/lib/api";
import "@/src/lib/routes-auth";
import "@/src/lib/routes-admin";
import "@/src/lib/routes-crm";
import "@/src/lib/routes-stock";
import "@/src/lib/routes-docs";
import "@/src/lib/routes-gst";
import "@/src/lib/routes-site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function run(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  return handle(req, (await ctx.params).path);
}
export { run as GET, run as POST, run as PUT, run as PATCH, run as DELETE };
