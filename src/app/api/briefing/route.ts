/**
 * POST /api/briefing — Generates an English or Hindi (Devanagari) WhatsApp-ready family AQI briefing
 * with Zod validation and IP rate limiting.
 */
import { NextRequest, NextResponse } from "next/server";
import { generateWhatsAppBriefing } from "@/lib/ai/gemini";
import { NO_STORE_HEADERS, toAiErrorResponse } from "@/lib/ai/httpError";
import { aiRateLimiter, getClientIp } from "@/lib/validation/rateLimit";
import { briefingRequestSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const clientIp = getClientIp(request);
  const limit = aiRateLimiter.check(clientIp);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded. Please wait a minute before generating another briefing.",
        code: "RATE_LIMIT_EXCEEDED",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(Math.ceil(limit.resetInMs / 1000)),
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const parsed = briefingRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid request payload.",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const briefing = await generateWhatsAppBriefing(parsed.data);
    return NextResponse.json(briefing, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (err) {
    return toAiErrorResponse(err, "Failed to generate WhatsApp family briefing.");
  }
}
