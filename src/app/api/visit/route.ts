import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { getApproximateGeo } from "@/lib/geo";
import { getSession } from "@/lib/session";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const locationConsent = body?.locationConsent === true;
  const session = await getSession();
  const jar = await cookies();
  let sessionKey = jar.get("fgc_visitor")?.value;
  if (!sessionKey) sessionKey = randomUUID();

  let visitor = await prisma.visitor.findUnique({ where: { sessionKey } });
  if (!visitor) {
    const count = await prisma.visitor.count();
    const displayName = `Visitor${String(count + 1).padStart(3, "0")}`;
    visitor = await prisma.visitor.create({ data: { sessionKey, displayName, ...(session?.userId ? { userId: session.userId } : {}) } });
  }

  let locationRecorded = false;

  if (locationConsent) {
    // Avoid duplicate location records when the same visitor moves between pages.
    const recentLocation = await prisma.locationEvent.findFirst({
      where: {
        visitorId: visitor.id,
        createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) }
      },
      select: { id: true }
    });

    // Collect location only with explicit consent and when no recent record exists.
    if (!recentLocation) {
      const geo = await getApproximateGeo();

      if (typeof geo.latitude === "number" && typeof geo.longitude === "number") {
        await prisma.locationEvent.create({
          data: { visitorId: visitor.id, ...geo }
        });
        locationRecorded = true;
      }
    }
  }
  await prisma.visitor.update({
    where: { id: visitor.id },
    data: {
      online: true,
      lastSeen: new Date(),
      ...(session?.userId ? { userId: session.userId } : {})
    }
  });
  jar.set("fgc_visitor", sessionKey, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 365 });
  return NextResponse.json({ ok: true, name: visitor.displayName, locationRecorded });
}
