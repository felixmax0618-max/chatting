import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
export async function POST() {
  const sessionKey = (await cookies()).get("fgc_visitor")?.value;
  if (sessionKey) await prisma.visitor.updateMany({ where: { sessionKey }, data: { online: true, lastSeen: new Date() } });
  return NextResponse.json({ ok: true });
}
