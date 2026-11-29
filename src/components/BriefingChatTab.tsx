/**
 * Tab 3 — Composes the WhatsApp Family Briefing generator and Family Air Copilot
 * with memoized live AQI + SmogShift grounding context.
 */
"use client";

import { useMemo } from "react";
import type {
  AqiApiResponse,
  HouseholdProfile,
  SmogShiftToggles,
} from "@/types";
import { buildSmogShiftContext } from "@/lib/ui/smogShiftContext";
import { buildAqiContext } from "@/lib/ui/vayuClient";
import { WhatsAppBriefingCard } from "@/components/WhatsAppBriefingCard";
import { FamilyCopilotCard } from "@/components/FamilyCopilotCard";

interface BriefingChatTabProps {
  aqiData: AqiApiResponse;
  profile: HouseholdProfile;
  toggles: SmogShiftToggles;
  commuteDistanceKm: number;
}

export function BriefingChatTab({
  aqiData,
  profile,
  toggles,
  commuteDistanceKm,
}: BriefingChatTabProps) {
  const sharedContext = useMemo(() => {
    const { summary } = buildSmogShiftContext(
      aqiData,
      toggles,
      commuteDistanceKm
    );
    return {
      aqiContext: buildAqiContext(aqiData),
      profile,
      smogShift: summary,
    };
  }, [aqiData, profile, toggles, commuteDistanceKm]);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <WhatsAppBriefingCard city={aqiData.city} sharedContext={sharedContext} />
      <FamilyCopilotCard
        city={aqiData.city}
        aqi={aqiData.naqi.aqi}
        sharedContext={sharedContext}
      />
    </div>
  );
}
