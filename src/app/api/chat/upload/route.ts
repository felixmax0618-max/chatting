import { NextResponse } from "next/server";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_UPLOADS = 10;

const uploadAttempts = new Map<
  string,
  { count: number; resetAt: number }
>();

function isAllowedImage(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff;
  }

  if (mimeType === "image/png") {
    return buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
      );
  }

  if (mimeType === "image/webp") {
    return buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP";
  }

  return false;
}

function checkUploadLimit(userId: string): boolean {
  const now = Date.now();
  const current = uploadAttempts.get(userId);

  if (!current || now >= current.resetAt) {
    uploadAttempts.set(userId, {
      count: 1,
      resetAt: now + WINDOW_MS,
    });
    return true;
  }

  if (current.count >= MAX_UPLOADS) {
    return false;
  }

  current.count += 1;
  return true;
}

function uploadToCloudinary(buffer: Buffer): Promise<UploadApiResponse> {
  return new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: "family-globe-chat",
          resource_type: "image",
          allowed_formats: ["jpg", "png", "webp"],
          transformation: [
            { width: 2000, height: 2000, crop: "limit" },
            { quality: "auto", fetch_format: "auto" },
          ],
        },
        (error, result) => {
          if (error) {
            reject(error);
            return;
          }

          if (!result?.secure_url) {
            reject(new Error("Cloudinary returned no secure URL."));
            return;
          }

          resolve(result);
        }
      )
      .end(buffer);
  });
}

export async function POST(request: Request) {
  try {
    const session = await getSession();

    if (!session?.userId) {
      return NextResponse.json(
        { error: "Please sign in before uploading photos." },
        { status: 401 }
      );
    }

    const contentLength = Number(request.headers.get("content-length") || 0);

    if (contentLength > MAX_FILE_SIZE + 1024 * 1024) {
      return NextResponse.json(
        { error: "File is too large. Maximum size is 8 MB." },
        { status: 413 }
      );
    }

    if (!checkUploadLimit(session.userId)) {
      return NextResponse.json(
        { error: "Upload limit reached. Please wait before uploading again." },
        { status: 429 }
      );
    }

    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;

    if (!cloudName || !apiKey || !apiSecret) {
      console.error("Cloudinary environment configuration is incomplete.");

      return NextResponse.json(
        { error: "Photo upload service is not configured." },
        { status: 503 }
      );
    }

    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
      secure: true,
    });

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select a photo." },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "Photo must be between 1 byte and 8 MB." },
        { status: 413 }
      );
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      return NextResponse.json(
        { error: "Only JPEG, PNG, and WebP images are supported." },
        { status: 415 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());

    if (!isAllowedImage(buffer, file.type)) {
      return NextResponse.json(
        { error: "The uploaded file is not a valid supported image." },
        { status: 415 }
      );
    }

    const result = await uploadToCloudinary(buffer);

    const expectedPrefix =
      `https://res.cloudinary.com/${cloudName}/image/upload/`;

    if (!result.secure_url.startsWith(expectedPrefix)) {
      console.error("Unexpected Cloudinary upload URL.");

      return NextResponse.json(
        { error: "Photo upload could not be verified." },
        { status: 502 }
      );
    }

    return NextResponse.json(
      { imageUrl: result.secure_url },
      { status: 201 }
    );
  } catch (error) {
    console.error("Chat photo upload error:", error);

    return NextResponse.json(
      { error: "Photo upload failed. Please try again." },
      { status: 500 }
    );
  }
}