import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";

async function globalRoom() {
  let room = await prisma.room.findFirst({
    where: { isGlobal: true },
    include: { members: true }
  });

  if (!room) {
    const legacy = await prisma.room.findFirst({
      orderBy: { createdAt: "asc" }
    });

    room = legacy
      ? await prisma.room.update({
          where: { id: legacy.id },
          data: { isGlobal: true, name: "Everyone" },
          include: { members: true }
        })
      : await prisma.room.create({
          data: { name: "Everyone", isGlobal: true },
          include: { members: true }
        });
  }

  return room;
}

export async function GET() {
  const session = await getSession();

  if (!session?.userId) {
    return NextResponse.json(
      { error: "Please sign in to continue." },
      { status: 401 }
    );
  }

  const [me, global, friendships, memberships] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, username: true }
    }),

    globalRoom(),

    prisma.friendship.findMany({
      where: {
        OR: [
          { senderId: session.userId },
          { receiverId: session.userId }
        ],
        status: "ACCEPTED"
      },
      include: {
        sender: { select: { id: true, username: true } },
        receiver: { select: { id: true, username: true } }
      }
    }),

    prisma.roomMember.findMany({
      where: { userId: session.userId },
      include: {
        room: {
          include: {
            members: {
              include: {
                user: {
                  select: { id: true, username: true }
                }
              }
            },
            messages: {
              orderBy: { createdAt: "desc" },
              take: 1
            }
          }
        }
      }
    })
  ]);

  const friends = friendships.map(f =>
    f.senderId === session.userId ? f.receiver : f.sender
  );

  const latestMessages = await prisma.message.findMany({
    where: { roomId: global.id },
    include: {
      user: {
        select: { id: true, username: true }
      }
    },
    orderBy: { createdAt: "desc" },
    take: 200
  });

  // Display the latest 200 messages in chronological order.
  const messages = latestMessages.reverse();

  // Last messages are retrieved together with each room.
  // This removes the previous N+1 database query pattern.
  const rooms = memberships
    .map(m => m.room)
    .filter(room => !room.isGlobal)
    .map(room => {
      const { messages: latest, ...roomData } = room;

      return {
        ...roomData,
        otherUser:
          room.members.find(member => member.userId !== session.userId)?.user || null,
        lastMessage: latest[0] || null
      };
    });

  return NextResponse.json({
    me,
    globalRoom: global,
    messages,
    friends,
    rooms
  });
}

export async function POST(req: Request) {
  const session = await getSession();

  if (!session?.userId) {
    return NextResponse.json(
      { error: "Please sign in to continue." },
      { status: 401 }
    );
  }

  const { body, roomId } = await req.json();

  if (
    typeof body !== "string" ||
    !body.trim() ||
    body.length > 2000
  ) {
    return NextResponse.json(
      { error: "Please enter a message (up to 2,000 characters)." },
      { status: 400 }
    );
  }

  const room = roomId
    ? await prisma.room.findUnique({
        where: { id: roomId },
        include: { members: true }
      })
    : await globalRoom();

  if (!room) {
    return NextResponse.json(
      { error: "Conversation not found." },
      { status: 404 }
    );
  }

  if (
    !room.isGlobal &&
    !room.members.some(member => member.userId === session.userId)
  ) {
    return NextResponse.json(
      { error: "You are not a member of this conversation." },
      { status: 403 }
    );
  }

  const message = await prisma.message.create({
    data: {
      body: body.trim(),
      roomId: room.id,
      userId: session.userId
    },
    include: {
      user: {
        select: { id: true, username: true }
      }
    }
  });

  return NextResponse.json(message);
}