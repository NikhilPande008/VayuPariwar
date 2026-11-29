/**
 * POST /api/chat — Handles sanitized, context-grounded Family Air Copilot Q&A and SmogShift explanations
 * with Zod validation (<=300 chars) and IP rate limiting.
 */
import { NextRequest, NextResponse } from "next/server";
import { generateCopilotReply } from "@/lib/ai/gemini";
import {
  NO_STORE_HEADERS,
  parseAiJsonRequest,
  toAiErrorResponse,
} from "@/lib/ai/httpError";
import { chatRequestSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const parsed = await parseAiJsonRequest(request, chatRequestSchema, {
    rateLimitMessage:
      "Rate limit exceeded. Please wait a minute before sending another question.",
    invalidPayloadMessage: "Invalid chat request.",
  });
  if (!parsed.ok) {
    return parsed.response;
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
