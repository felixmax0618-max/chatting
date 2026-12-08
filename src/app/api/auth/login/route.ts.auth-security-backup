import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";

export async function POST(req: Request) {
  const { username, password } = await req.json();
  const user = await prisma.user.findUnique({ where: { username } });
  if (!user || !(await bcrypt.compare(password || "", user.passwordHash))) return NextResponse.json({ error: "The username or password is incorrect." }, { status: 401 });
  await createSession({ userId: user.id, username: user.username });
  return NextResponse.json({ ok: true });
}
