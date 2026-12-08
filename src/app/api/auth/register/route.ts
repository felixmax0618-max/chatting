import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";

export async function POST(req: Request) {
  const { username, password } = await req.json();
  if (typeof username !== "string" || !/^[a-zA-Z0-9_가-힣]{3,24}$/.test(username)) return NextResponse.json({ error: "The username must be 3–24 characters long and may only contain letters, numbers, and underscores." }, { status: 400 });
  if (typeof password !== "string" || password.length < 8) return NextResponse.json({ error: "The password must be at least 8 characters long." }, { status: 400 });
  if (await prisma.user.findUnique({ where: { username } })) return NextResponse.json({ error: "This name is already in use." }, { status: 409 });
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({ data: { username, passwordHash } });
  await createSession({ userId: user.id, username: user.username });
  return NextResponse.json({ ok: true });
}
