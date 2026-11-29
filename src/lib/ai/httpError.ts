/**
 * Shared HTTP request guard and error response helpers for Gemini API Route Handlers
 * enforcing IP rate limits, payload size bounds, typed 400/413/429/5xx envelopes, and no-store headers.
 */
import { type NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { GeminiApiError, GeminiConfigError } from "@/lib/ai/gemini";
import { aiRateLimiter, getClientIp } from "@/lib/validation/rateLimit";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export const MAX_AI_BODY_BYTES = 16_384;

export type ParsedAiRequest<T> =
  | { ok: true; data: T }
  | { ok: false; response: NextResponse };

/**
 * Enforces shared AI IP rate limiting, bounded JSON body parsing, and Zod validation
 * with consistent `{ error, code, details? }` envelopes across all POST AI routes.
 */
export async function parseAiJsonRequest<TSchema extends z.ZodType>(
  request: NextRequest,
  schema: TSchema,
  options: {
    rateLimitMessage: string;
    invalidPayloadMessage: string;
  }
): Promise<ParsedAiRequest<z.output<TSchema>>> {
  const clientIp = getClientIp(request);
  const limit = aiRateLimiter.check(clientIp);
  if (!limit.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: options.rateLimitMessage,
          code: "RATE_LIMIT_EXCEEDED",
        },
        {
          status: 429,
          headers: {
            ...NO_STORE_HEADERS,
            "Retry-After": String(Math.ceil(limit.resetInMs / 1000)),
          },
        }
      ),
    };
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request body.", code: "INVALID_JSON" },
        { status: 400, headers: NO_STORE_HEADERS }
      ),
    };
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_AI_BODY_BYTES) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Request payload exceeds the 16 KB limit.",
          code: "PAYLOAD_TOO_LARGE",
        },
        { status: 413, headers: NO_STORE_HEADERS }
      ),
    };
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request body.", code: "INVALID_JSON" },
        { status: 400, headers: NO_STORE_HEADERS }
      ),
    };
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: options.invalidPayloadMessage,
          code: "VALIDATION_ERROR",
          details: parsed.error.flatten().fieldErrors,
        },
        { status: 400, headers: NO_STORE_HEADERS }
      ),
    };
  }

  return { ok: true, data: parsed.data };
}

/**
 * Converts typed Gemini errors or unexpected exceptions into standardized NextResponse payloads.
 */
export function toAiErrorResponse(
  err: unknown,
  fallbackMessage: string
): NextResponse {
  if (err instanceof GeminiConfigError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      { status: err.status, headers: NO_STORE_HEADERS }
    );
  }

  if (err instanceof GeminiApiError) {
    return NextResponse.json(
      { error: err.message, code: err.code },
      {
        status: err.status,
        headers: {
          ...NO_STORE_HEADERS,
          ...(err.status === 429 ? { "Retry-After": "30" } : {}),
        },
      }
    );
  }

  return NextResponse.json(
    { error: fallbackMessage, code: "AI_GENERATION_FAILED" },
    { status: 502, headers: NO_STORE_HEADERS }
  );
}
