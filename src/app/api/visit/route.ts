import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getApproximateGeo } from "@/lib/geo";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const locationConsent = body?.locationConsent === true;
  const jar = await cookies();
  let sessionKey = jar.get("fgc_visitor")?.value;
  if (!sessionKey) sessionKey = randomUUID();

  let visitor = await prisma.visitor.findUnique({ where: { sessionKey } });
  if (!visitor) {
    const count = await prisma.visitor.count();
    const displayName = `Visitor${String(count + 1).padStart(3, "0")}`;
    visitor = await prisma.visitor.create({ data: { sessionKey, displayName } });
  }

  if (locationConsent) {
    // Location is collected only after the visitor explicitly opts in.
    // Visitor presence itself is tracked separately so the admin can see online users.
    const geo = await getApproximateGeo();
    if (typeof geo.latitude === "number" && typeof geo.longitude === "number") {
      await prisma.locationEvent.create({ data: { visitorId: visitor.id, ...geo } });
    }
  }
  await prisma.visitor.update({ where: { id: visitor.id }, data: { online: true, lastSeen: new Date() } });
  jar.set("fgc_visitor", sessionKey, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return NextResponse.json({ ok: true, name: visitor.displayName, locationRecorded: locationConsent });
}
