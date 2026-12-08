
const next = require("next");
const { createServer } = require("http");
const { Server } = require("socket.io");
const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const visitorSockets = new Map();
const userSockets = new Map();
const userMessageTimes = new Map();

function allowMessage(userId) {
  const now = Date.now();
  const recent = (userMessageTimes.get(userId) || [])
    .filter(time => now - time < 60000);

  const lastFiveSeconds = recent.filter(time => now - time < 5000).length;

  if (recent.length >= 30 || lastFiveSeconds >= 5) {
    userMessageTimes.set(userId, recent);
    return false;
  }

  recent.push(now);
  userMessageTimes.set(userId, recent);
  return true;
}

setInterval(() => {
  const now = Date.now();

  for (const [userId, times] of userMessageTimes) {
    const active = times.filter(time => now - time < 60000);

    if (active.length) {
      userMessageTimes.set(userId, active);
    } else {
      userMessageTimes.delete(userId);
    }
  }
}, 60000).unref();
const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = Number(process.env.PORT || 3000);

function getCookie(cookieHeader, name) {
  if (!cookieHeader) return null;

  const item = cookieHeader
    .split(";")
    .map(value => value.trim())
    .find(value => value.startsWith(`${name}=`));

  if (!item) return null;

  try {
    return decodeURIComponent(item.slice(name.length + 1));
  } catch {
    return null;
  }
}

function sendAck(ack, result) {
  if (typeof ack === "function") ack(result);
}

async function ensureGlobalRoom() {
  let room = await prisma.room.findFirst({
    where: { isGlobal: true },
    select: { id: true }
  });

  if (!room) {
    const legacy = await prisma.room.findFirst({
      orderBy: { createdAt: "asc" },
      select: { id: true }
    });

    if (legacy) {
      room = await prisma.room.update({
        where: { id: legacy.id },
        data: { isGlobal: true, name: "Everyone" },
        select: { id: true }
      });
    } else {
      room = await prisma.room.create({
        data: { name: "Everyone", isGlobal: true },
        select: { id: true }
      });
    }
  }

  return room;
}

async function canAccessRoom(roomId, userId) {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: { id: true, isGlobal: true }
  });

  if (!room) return false;
  if (room.isGlobal) return true;

  const member = await prisma.roomMember.findUnique({
    where: {
      roomId_userId: { roomId, userId }
    },
    select: { id: true }
  });

  return Boolean(member);
}

async function main() {
  const app = next({ dev, hostname, port });
  const handle = app.getRequestHandler();

  await app.prepare();

  const httpServer = createServer((req, res) => {
    handle(req, res);
  });

  const io = new Server(httpServer, {
    path: "/socket.io",
    transports: ["websocket", "polling"]
  });

  // Authenticate registered users or identify an existing visitor.
  io.use(async (socket, nextAuth) => {
    try {
      const secret = process.env.SESSION_SECRET;

      if (!secret || secret.length < 32) {
        throw new Error("SESSION_SECRET is not configured.");
      }

      const token = getCookie(socket.request.headers.cookie, "fgc_session");

      if (token) {
        const { jwtVerify } = await import("jose");
        const { payload } = await jwtVerify(
          token,
          new TextEncoder().encode(secret)
        );

        if (typeof payload.userId !== "string") {
          throw new Error("Invalid session.");
        }

        socket.data.userId = payload.userId;
      } else {
        const visitorSessionKey = getCookie(
          socket.request.headers.cookie,
          "fgc_visitor"
        );

        if (!visitorSessionKey) {
          throw new Error("Visitor session required.");
        }

        const visitor = await prisma.visitor.findUnique({
          where: { sessionKey: visitorSessionKey },
          select: { id: true }
        });

        if (!visitor) {
          throw new Error("Unknown visitor.");
        }

        socket.data.visitorSessionKey = visitorSessionKey;
      }

      nextAuth();
    } catch {
      nextAuth(new Error("Authentication required."));
    }
  });

  io.on("connection", socket => {
    const userId = socket.data.userId;
    const visitorSessionKey = getCookie(socket.request.headers.cookie, "fgc_visitor");

    if (visitorSessionKey) {
      let sockets = visitorSockets.get(visitorSessionKey);
      if (!sockets) {
        sockets = new Set();
        visitorSockets.set(visitorSessionKey, sockets);
      }
      sockets.add(socket.id);

      prisma.visitor.updateMany({
        where: { sessionKey: visitorSessionKey },
        data: { online: true, lastSeen: new Date() }
      }).catch(error => console.error("Visitor online update error:", error));
    }

    console.log("Chat socket connected:", socket.id);

    // Join a public or private conversation after authorization.
    socket.on("chat:join", async (payload = {}, ack) => {
      if (!userId) return sendAck(ack, { ok: false, error: "Please sign in to chat." });
      try {
        let roomId = payload.roomId;

        if (!roomId || typeof roomId !== "string") {
          const global = await ensureGlobalRoom();
          roomId = global.id;
        }

        if (!(await canAccessRoom(roomId, userId))) {
          return sendAck(ack, {
            ok: false,
            error: "Conversation access denied."
          });
        }

        await socket.join(`room:${roomId}`);

        sendAck(ack, { ok: true, roomId });
      } catch (error) {
        console.error("Chat join error:", error);

        sendAck(ack, {
          ok: false,
          error: "Could not join conversation."
        });
      }
    });

    // Save text and/or photo messages, then broadcast immediately.
    socket.on("chat:send", async (payload = {}, ack) => {
      if (!userId) {
        return sendAck(ack, {
          ok: false,
          error: "Please sign in to chat."
        });
      }

      try {
        const body = typeof payload.body === "string"
          ? payload.body.trim()
          : "";

        const imageUrl = typeof payload.imageUrl === "string"
          ? payload.imageUrl
          : "";

        let roomId = payload.roomId;

        if (
          typeof payload.body !== "string" ||
          body.length > 2000 ||
          imageUrl.length > 2048 ||
          (payload.imageUrl !== undefined &&
            payload.imageUrl !== null &&
            typeof payload.imageUrl !== "string") ||
          (!body && !imageUrl)
        ) {
          return sendAck(ack, {
            ok: false,
            error: "Invalid message."
          });
        }

        if (imageUrl) {
          const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
          const expectedPrefix =
            `https://res.cloudinary.com/${cloudName}/image/upload/`;

          if (
            !cloudName ||
            !imageUrl.startsWith(expectedPrefix) ||
            imageUrl.includes("\\") ||
            /\s/.test(imageUrl)
          ) {
            return sendAck(ack, {
              ok: false,
              error: "Invalid photo URL."
            });
          }
        }

        if (!roomId || typeof roomId !== "string") {
          const global = await ensureGlobalRoom();
          roomId = global.id;
        }

        if (!socket.rooms.has(`room:${roomId}`)) {
          return sendAck(ack, {
            ok: false,
            error: "Join the conversation first."
          });
        }

        if (!(await canAccessRoom(roomId, userId))) {
          return sendAck(ack, {
            ok: false,
            error: "Conversation access denied."
          });
        }

        if (!allowMessage(userId)) {
          return sendAck(ack, {
            ok: false,
            error: "You are sending messages too quickly. Please wait."
          });
        }

        const message = await prisma.message.create({
          data: {
            body,
            imageUrl: imageUrl || null,
            roomId,
            userId
          },
          include: {
            user: {
              select: {
                id: true,
                username: true
              }
            }
          }
        });

        io.to(`room:${roomId}`).emit("chat:new", message);

        sendAck(ack, {
          ok: true,
          message
        });
      } catch (error) {
        console.error("Chat send error:", error);

        sendAck(ack, {
          ok: false,
          error: "Message could not be sent."
        });
      }
    });
    socket.on("disconnect", async () => {
      console.log("Chat socket disconnected:", socket.id);
      if (visitorSessionKey) {
        const sockets = visitorSockets.get(visitorSessionKey);

        if (sockets) {
          sockets.delete(socket.id);

          if (sockets.size === 0) {
            visitorSockets.delete(visitorSessionKey);

            try {
              await prisma.visitor.updateMany({
                where: { sessionKey: visitorSessionKey },
                data: { online: false, lastSeen: new Date() }
              });
            } catch (error) {
              console.error("Visitor offline update error:", error);
            }
          }
        }
      }
    });
  });

  httpServer.listen(port, hostname, () => {
    console.log(`Chat server ready at http://${hostname}:${port}`);
    console.log("Socket.IO real-time messaging enabled.");
  });

  async function shutdown() {
    console.log("Shutting down chat server...");

    io.close();

    httpServer.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  }

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch(async error => {
  console.error("Server startup failed:", error);
  await prisma.$disconnect();
  process.exit(1);
});
