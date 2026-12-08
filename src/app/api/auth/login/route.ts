import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/session";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const ip = getRequestIp(req);

    if (Number(req.headers.get("content-length") || 0) > 16384) {
      return NextResponse.json(
        { error: "Request is too large." },
        { status: 413 }
      );
    }

    const ipLimit = consumeRateLimit(
      `login:ip:${ip}`,
      30,
      15 * 60 * 1000
    );

    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(ipLimit.retryAfterSeconds) }
        }
      );
    }

    const body = await req.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request." },
        { status: 400 }
      );
    }

    const username =
      typeof body.username === "string" ? body.username.trim() : "";
    const password =
      typeof body.password === "string" ? body.password : "";

    if (!username || username.length > 64 || !password || password.length > 256) {
      return NextResponse.json(
        { error: "The username or password is incorrect." },
        { status: 401 }
      );
    }

    const usernameLimit = consumeRateLimit(
      `login:user:${username.toLowerCase()}`,
      10,
      15 * 60 * 1000
    );

    if (!usernameLimit.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(usernameLimit.retryAfterSeconds) }
        }
      );
    }

    const user = await prisma.user.findUnique({ where: { username } });

    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return NextResponse.json(
        { error: "The username or password is incorrect." },
        { status: 401 }
      );
    }

    const visitorKey = (await cookies()).get("fgc_visitor")?.value;
    if (visitorKey) {
      await prisma.visitor.updateMany({
        where: { sessionKey: visitorKey },
        data: { userId: user.id }
      });
    }

    await createSession({ userId: user.id, username: user.username });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Login API error:", error);

    return NextResponse.json(
      { error: "The login request could not be completed." },
      { status: 500 }
    );
  }
}