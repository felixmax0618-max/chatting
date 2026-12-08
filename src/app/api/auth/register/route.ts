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
      `register:ip:${ip}`,
      5,
      60 * 60 * 1000
    );

    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please try again later." },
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

    if (!/^[A-Za-z0-9_]{3,24}$/.test(username)) {
      return NextResponse.json(
        {
          error: "The username must be 3-24 characters long and may only contain letters, numbers, and underscores."
        },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: "The password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (Buffer.byteLength(password, "utf8") > 72) {
      return NextResponse.json(
        { error: "The password must not exceed 72 UTF-8 bytes." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { username }
    });

    if (existing) {
      return NextResponse.json(
        { error: "This name is already in use." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await prisma.user.create({
      data: { username, passwordHash }
    });

    const visitorKey = (await cookies()).get("fgc_visitor")?.value;
    if (visitorKey) {
      await prisma.visitor.updateMany({
        where: { sessionKey: visitorKey },
        data: { userId: user.id }
      });
    }

    await createSession({
      userId: user.id,
      username: user.username
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return NextResponse.json(
        { error: "This name is already in use." },
        { status: 409 }
      );
    }

    console.error("Registration API error:", error);

    return NextResponse.json(
      { error: "The registration request could not be completed." },
      { status: 500 }
    );
  }
}