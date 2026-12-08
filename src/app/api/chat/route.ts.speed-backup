import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

async function globalRoom() {
  let room = await prisma.room.findFirst({ where: { isGlobal: true }, include: { members: true } });
  if (!room) {
    const legacy = await prisma.room.findFirst({ orderBy: { createdAt: "asc" } });
    room = legacy ? await prisma.room.update({ where: { id: legacy.id }, data: { isGlobal: true, name: "Everyone" }, include: { members: true } }) : await prisma.room.create({ data: { name: "Everyone", isGlobal: true }, include: { members: true } });
  }
  return room;
}

export async function GET() {
  const session = await getSession();
  if (!session?.userId) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  const [me, global, friendships, memberships] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.userId }, select: { id: true, username: true } }),
    globalRoom(),
    prisma.friendship.findMany({ where: { OR: [{ senderId: session.userId }, { receiverId: session.userId }], status: "ACCEPTED" }, include: { sender: { select: { id: true, username: true } }, receiver: { select: { id: true, username: true } } } }),
    prisma.roomMember.findMany({ where: { userId: session.userId }, include: { room: { include: { members: { include: { user: { select: { id: true, username: true } } } } } } } })
  ]);
  const friends = friendships.map(f => f.senderId === session.userId ? f.receiver : f.sender);
  const rooms = memberships.map(m => m.room).filter(r => !r.isGlobal);
  const messages = await prisma.message.findMany({ where: { roomId: global.id }, include: { user: { select: { id: true, username: true } } }, orderBy: { createdAt: "asc" }, take: 200 });
  const direct = await Promise.all(rooms.map(async room => ({ ...room, otherUser: room.members.find(m => m.userId !== session.userId)?.user || null, lastMessage: await prisma.message.findFirst({ where: { roomId: room.id }, orderBy: { createdAt: "desc" } }) })));
  return NextResponse.json({ me, globalRoom: global, messages, friends, rooms: direct });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.userId) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });
  const { body, roomId } = await req.json();
  if (typeof body !== "string" || !body.trim() || body.length > 2000) return NextResponse.json({ error: "Please enter a message (up to 2,000 characters)." }, { status: 400 });
  const room = roomId ? await prisma.room.findUnique({ where: { id: roomId }, include: { members: true } }) : await globalRoom();
  if (!room) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  if (!room.isGlobal && !room.members.some(m => m.userId === session.userId)) return NextResponse.json({ error: "You are not a member of this conversation." }, { status: 403 });
  const message = await prisma.message.create({ data: { body: body.trim(), roomId: room.id, userId: session.userId }, include: { user: { select: { id: true, username: true } } } });
  return NextResponse.json(message);
}
