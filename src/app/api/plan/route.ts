/**
 * POST /api/plan — Validates household & live AQI context, enforces IP rate limiting and 30-min caching,
 * and returns a schema-constrained Gemini (gemini-3.1-flash-lite) Safe-Window Family Plan + Home Shield hacks.
 */
import { NextRequest, NextResponse } from "next/server";
import { planCache } from "@/lib/aqi/cache";
import { generateFamilyPlan } from "@/lib/ai/gemini";
import {
  NO_STORE_HEADERS,
  parseAiJsonRequest,
  toAiErrorResponse,
} from "@/lib/ai/httpError";
import { buildPlanCacheKey } from "@/lib/ai/prompts";
import { planRequestSchema } from "@/lib/validation/schemas";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const parsed = await parseAiJsonRequest(request, planRequestSchema, {
    rateLimitMessage:
      "Rate limit exceeded. Please wait a minute before generating another plan.",
    invalidPayloadMessage: "Invalid request payload.",
  });
  if (!parsed.ok) {
    return parsed.response;
  }

  const cacheKey = buildPlanCacheKey(
    parsed.data.aqiContext,
    parsed.data.profile
  );
  const cached = planCache.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached, {
      status: 200,
      headers: { ...NO_STORE_HEADERS, "X-Cache": "HIT" },
    });
  }

  try {
    const plan = await generateFamilyPlan(parsed.data);
    planCache.set(cacheKey, plan);
    return NextResponse.json(plan, {
      status: 200,
      headers: { ...NO_STORE_HEADERS, "X-Cache": "MISS" },
    });
  } catch (err) {
    return toAiErrorResponse(
      err,
      "Failed to generate personalized family plan."
    );
  }
}
