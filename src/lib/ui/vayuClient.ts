/**
 * Pure client-side constants, tab navigation math, grounding context builders,
 * and resilient fetch helpers supporting useVayuPariwar and UI cards.
 */

import type {
  AqiContextInput,
  BriefingRequestInput,
  ChatRequestInput,
} from "@/lib/validation/schemas";
import type {
  AqiApiResponse,
  FamilyPlanResponse,
  HouseholdProfile,
  SmogShiftToggles,
} from "@/types";

export type TabId = "plan" | "smogshift" | "briefing";

export const VAYU_TABS: readonly { id: TabId; label: string }[] = [
  { id: "plan", label: "Safe-Window Family Plan" },
  { id: "smogshift", label: "SmogShift Simulator" },
  { id: "briefing", label: "Family Briefing & Copilot" },
];

export const DEFAULT_PROFILE: HouseholdProfile = {
  members: ["commuter", "child", "senior"],
  commuteMode: "solo_car",
  hasHepaPurifier: false,
  kitchenSetup: "gas_no_chimney",
  flatExposure: "roadside_low",
};

export const DEFAULT_TOGGLES: SmogShiftToggles = {
  baselineCommute: "solo_car",
  selectedCommute: "solo_car",
  shiftToSafeWindow: false,
  indoorHabits: false,
  personalProtection: false,
};

export function buildAqiQuery(
  cityId: string,
  coords: { lat: number; lon: number } | null
): string {
  return cityId === "geo" && coords
    ? `lat=${coords.lat}&lon=${coords.lon}&city=Current%20Location`
    : `city=${encodeURIComponent(cityId)}`;
}

/**
 * Builds normalized AqiContextInput from live AQI response (coalescing null pollutants to undefined).
 */
export function buildAqiContext(currentAqi: AqiApiResponse): AqiContextInput {
  return {
    city: currentAqi.city,
    stationName: currentAqi.stationName,
    measuredAt: currentAqi.measuredAt,
    sourceType: currentAqi.sourceType,
    aqi: currentAqi.naqi.aqi,
    category: currentAqi.naqi.category,
    primaryPollutant: currentAqi.naqi.primaryPollutant,
    pm25: currentAqi.pollutants.pm25 ?? undefined,
    pm10: currentAqi.pollutants.pm10 ?? undefined,
    bestWindow: currentAqi.safeWindow.bestWindow,
    peakWindow: currentAqi.safeWindow.peakWindow,
    reductionPercent: currentAqi.safeWindow.reductionPercent,
  };
}

/**
 * Safely parses a fetch Response JSON body, returning null on empty or non-JSON gateway pages.
 */
export async function readJsonSafely<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export function isAbortError(err: unknown, signal?: AbortSignal): boolean {
  return (
    Boolean(signal?.aborted) ||
    (err instanceof Error && err.name === "AbortError")
  );
}

export function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export async function requestLiveAqi(
  cityId: string,
  coords: { lat: number; lon: number } | null,
  signal?: AbortSignal
): Promise<AqiApiResponse> {
  const query = buildAqiQuery(cityId, coords);
  const res = await fetch(`/api/aqi?${query}`, {
    cache: "no-store",
    signal,
  });
  const json = await readJsonSafely<AqiApiResponse & { error?: string }>(res);
  if (!res.ok || !json || typeof json.stationName !== "string") {
    throw new Error(
      json?.error ?? "Failed to fetch live air quality readings."
    );
  }
  return json;
}

export async function requestFamilyPlan(
  currentAqi: AqiApiResponse,
  currentProfile: HouseholdProfile,
  signal?: AbortSignal
): Promise<FamilyPlanResponse> {
  const res = await fetch("/api/plan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({
      aqiContext: buildAqiContext(currentAqi),
      profile: currentProfile,
    }),
  });
  const json = await readJsonSafely<FamilyPlanResponse & { error?: string }>(
    res
  );
  if (!res.ok || !json || typeof json.headline !== "string") {
    throw new Error(
      json?.error ?? "Unable to generate personalized family plan."
    );
  }
  return json;
}

export async function requestBriefing(
  payload: BriefingRequestInput,
  signal?: AbortSignal
): Promise<string> {
  const res = await fetch("/api/briefing", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify(payload),
  });
  const data = await readJsonSafely<{ message?: string; error?: string }>(res);
  if (!res.ok || !data?.message) {
    throw new Error(data?.error ?? "Unable to generate WhatsApp briefing.");
  }
  return data.message;
}

export async function requestCopilotReply(
  payload: ChatRequestInput,
  signal?: AbortSignal
): Promise<string> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify(payload),
  });
  const data = await readJsonSafely<{ reply?: string; error?: string }>(res);
  if (!res.ok || !data?.reply) {
    throw new Error(data?.error ?? "Copilot could not answer right now.");
  }
  return data.reply;
}

export function getNextTabIndex(
  key: string,
  currentIndex: number,
  tabCount: number
): number | null {
  if (key === "ArrowRight") return (currentIndex + 1) % tabCount;
  if (key === "ArrowLeft") return (currentIndex - 1 + tabCount) % tabCount;
  if (key === "Home") return 0;
  if (key === "End") return tabCount - 1;
  return null;
}
