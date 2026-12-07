import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";

export async function POST(req: Request) {
  const { username, password } = await req.json();
  if (typeof username !== "string" || !/^[a-zA-Z0-9_가-힣]{3,24}$/.test(username)) return NextResponse.json({ error: "사용자 이름은 3~24자, 문자·숫자·밑줄만 사용할 수 있습니다." }, { status: 400 });
  if (typeof password !== "string" || password.length < 8) return NextResponse.json({ error: "비밀번호는 8자 이상이어야 합니다." }, { status: 400 });
  if (await prisma.user.findUnique({ where: { username } })) return NextResponse.json({ error: "이미 사용 중인 이름입니다." }, { status: 409 });
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await prisma.user.create({ data: { username, passwordHash } });
  await createSession({ userId: user.id, username: user.username });
  return NextResponse.json({ ok: true });
}
