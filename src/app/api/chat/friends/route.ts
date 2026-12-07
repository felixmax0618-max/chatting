import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.userId) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const { username } = await req.json();
  if (typeof username !== "string" || !username.trim()) return NextResponse.json({ error: "Enter a username." }, { status: 400 });
  const target = await prisma.user.findUnique({ where: { username: username.trim() }, select: { id: true, username: true } });
  if (!target) return NextResponse.json({ error: "No user found with that username." }, { status: 404 });
  if (target.id === session.userId) return NextResponse.json({ error: "You cannot add yourself." }, { status: 400 });
  const existing = await prisma.friendship.findFirst({ where: { OR: [{ senderId: session.userId, receiverId: target.id }, { senderId: target.id, receiverId: session.userId }] } });
  if (!existing) await prisma.friendship.create({ data: { senderId: session.userId, receiverId: target.id, status: "ACCEPTED" } });
  const pair = [session.userId, target.id].sort();
  let room = await prisma.room.findFirst({ where: { isGlobal: false, AND: [{ members: { some: { userId: pair[0] } } }, { members: { some: { userId: pair[1] } } }] }, include: { members: true } });
  if (!room) {
    room = await prisma.room.create({ data: { name: `Chat with ${target.username}`, members: { create: [{ userId: session.userId }, { userId: target.id }] } }, include: { members: true } });
  }
  return NextResponse.json({ ok: true, friend: target, roomId: room.id });
}
