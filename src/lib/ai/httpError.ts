/**
 * Shared HTTP response helpers for Gemini API Route Handlers with no-store headers
 * and safe error classification that never leaks raw internal exception strings.
 */
import { NextResponse } from "next/server";
import { GeminiApiError, GeminiConfigError } from "@/lib/ai/gemini";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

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
