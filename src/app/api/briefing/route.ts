/**
 * POST /api/briefing — Generates an English or Hindi (Devanagari) WhatsApp-ready family AQI briefing
 * with Zod validation and IP rate limiting.
 */
import { NextRequest, NextResponse } from "next/server";
import { generateWhatsAppBriefing } from "@/lib/ai/gemini";
import {
  NO_STORE_HEADERS,
  parseAiJsonRequest,
  toAiErrorResponse,
} from "@/lib/ai/httpError";
import { briefingRequestSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const parsed = await parseAiJsonRequest(request, briefingRequestSchema, {
    rateLimitMessage:
      "Rate limit exceeded. Please wait a minute before generating another briefing.",
    invalidPayloadMessage: "Invalid request payload.",
  });
  if (!parsed.ok) {
    return parsed.response;
  }

  try {
    const briefing = await generateWhatsAppBriefing(parsed.data);
    return NextResponse.json(briefing, {
      status: 200,
      headers: NO_STORE_HEADERS,
    });
  } catch (err) {
    return toAiErrorResponse(
      err,
      "Failed to generate WhatsApp family briefing."
    );
  }
}
