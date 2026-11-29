/**
 * Shared client-side SmogShift summary builder used by lazy-loaded Tab 2 and Tab 3 views.
 */
import { calculateSmogShift } from "@/lib/engine/smogShift";
import type { SmogShiftSummaryInput } from "@/lib/validation/schemas";
import type {
  AqiApiResponse,
  SmogShiftResult,
  SmogShiftToggles,
} from "@/types";

export function buildSmogShiftContext(
  aqiData: AqiApiResponse,
  toggles: SmogShiftToggles,
  commuteDistanceKm: number
): { result: SmogShiftResult; summary: SmogShiftSummaryInput } {
  const currentPm25 =
    aqiData.pollutants.pm25 ?? aqiData.safeWindow.peakWindow.avgPm25;
  const safeWindowPm25 = aqiData.safeWindow.bestWindow.avgPm25;
  const result = calculateSmogShift(
    currentPm25,
    safeWindowPm25,
    toggles,
    commuteDistanceKm
  );
  return {
    result,
    summary: {
      pm25ReductionPercent: result.pm25ReductionPercent,
      co2AvoidedKgPerDay: result.co2AvoidedKgPerDay,
      selectedCommute: toggles.selectedCommute,
      shiftToSafeWindow: toggles.shiftToSafeWindow,
      indoorHabits: toggles.indoorHabits,
      personalProtection: toggles.personalProtection,
    },
  };
}
