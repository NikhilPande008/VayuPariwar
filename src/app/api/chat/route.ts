/**
 * POST /api/chat — Handles sanitized, context-grounded Family Air Copilot Q&A and SmogShift explanations
 * with Zod validation (<=300 chars) and IP rate limiting.
 */
import { NextRequest, NextResponse } from "next/server";
import { generateCopilotReply } from "@/lib/ai/gemini";
import { NO_STORE_HEADERS, toAiErrorResponse } from "@/lib/ai/httpError";
import { aiRateLimiter, getClientIp } from "@/lib/validation/rateLimit";
import { chatRequestSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const clientIp = getClientIp(request);
  const limit = aiRateLimiter.check(clientIp);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: "Rate limit exceeded. Please wait a minute before sending another question.",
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

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid chat request.",
        details: parsed.error.flatten().fieldErrors,
      },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const response = await generateCopilotReply(parsed.data);
    return NextResponse.json(response, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (err) {
    return toAiErrorResponse(err, "Failed to generate copilot response.");
  }
}
