/**
 * Client-side state and AbortController-guarded data orchestration hook for VayuPariwar.
 * Manages selected city/geolocation, live AQI fetching, personalized family plan fetching,
 * household profile, SmogShift toggles, and accessible tab keyboard navigation.
 */
"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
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

const DEFAULT_PROFILE: HouseholdProfile = {
  members: ["commuter", "child", "senior"],
  commuteMode: "solo_car",
  hasHepaPurifier: false,
  kitchenSetup: "gas_no_chimney",
  flatExposure: "roadside_low",
};

const DEFAULT_TOGGLES: SmogShiftToggles = {
  baselineCommute: "solo_car",
  selectedCommute: "solo_car",
  shiftToSafeWindow: false,
  indoorHabits: false,
  personalProtection: false,
};

export function useVayuPariwar() {
  const [activeTab, setActiveTab] = useState<TabId>("plan");
  const [selectedCityId, setSelectedCityId] = useState<string>("delhi");
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lon: number } | null>(
    null
  );
  const [geoLoading, setGeoLoading] = useState(false);

  const [aqiData, setAqiData] = useState<AqiApiResponse | null>(null);
  const [aqiLoading, setAqiLoading] = useState(true);
  const [aqiError, setAqiError] = useState<string | null>(null);

  const [profile, setProfile] = useState<HouseholdProfile>(DEFAULT_PROFILE);
  const [toggles, setToggles] = useState<SmogShiftToggles>(DEFAULT_TOGGLES);
  const [commuteDistanceKm, setCommuteDistanceKm] = useState<number>(20);

  const [plan, setPlan] = useState<FamilyPlanResponse | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const retryAqiAbortRef = useRef<AbortController | null>(null);
  const retryPlanAbortRef = useRef<AbortController | null>(null);

  const fetchAqi = useCallback(
    async (
      cityId: string,
      coords: { lat: number; lon: number } | null,
      signal?: AbortSignal
    ) => {
      setAqiLoading(true);
      setAqiError(null);
      setAqiData(null);
      setPlan(null);
      try {
        const query =
          cityId === "geo" && coords
            ? `lat=${coords.lat}&lon=${coords.lon}&city=Current%20Location`
            : `city=${encodeURIComponent(cityId)}`;

        const res = await fetch(`/api/aqi?${query}`, {
          cache: "no-store",
          signal,
        });
        const json = (await res.json()) as AqiApiResponse & { error?: string };
        if (signal?.aborted) return;
        if (!res.ok) {
          throw new Error(
            json.error ?? "Failed to fetch live air quality readings."
          );
        }
        setAqiData(json);
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setAqiData(null);
        setAqiError(
          err instanceof Error
            ? err.message
            : "Live air quality data is currently unreachable."
        );
      } finally {
        if (!signal?.aborted) {
          setAqiLoading(false);
        }
      }
    },
    []
  );

  const fetchPlan = useCallback(
    async (
      currentAqi: AqiApiResponse,
      currentProfile: HouseholdProfile,
      signal?: AbortSignal
    ) => {
      setPlanLoading(true);
      setPlanError(null);
      try {
        const res = await fetch("/api/plan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          signal,
          body: JSON.stringify({
            aqiContext: {
              city: currentAqi.city,
              stationName: currentAqi.stationName,
              measuredAt: currentAqi.measuredAt,
              sourceType: currentAqi.sourceType,
              aqi: currentAqi.naqi.aqi,
              category: currentAqi.naqi.category,
              primaryPollutant: currentAqi.naqi.primaryPollutant,
              pm25: currentAqi.pollutants.pm25,
              pm10: currentAqi.pollutants.pm10,
              bestWindow: currentAqi.safeWindow.bestWindow,
              peakWindow: currentAqi.safeWindow.peakWindow,
              reductionPercent: currentAqi.safeWindow.reductionPercent,
            },
            profile: currentProfile,
          }),
        });
        const json = (await res.json()) as FamilyPlanResponse & {
          error?: string;
        };
        if (signal?.aborted) return;
        if (!res.ok) {
          throw new Error(
            json.error ?? "Unable to generate personalized family plan."
          );
        }
        setPlan(json);
      } catch (err) {
        if (
          signal?.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setPlan(null);
        setPlanError(
          err instanceof Error
            ? err.message
            : "Could not load personalized AI plan."
        );
      } finally {
        if (!signal?.aborted) {
          setPlanLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    retryAqiAbortRef.current?.abort();
    const controller = new AbortController();
    void fetchAqi(selectedCityId, geoCoords, controller.signal);
    return () => {
      controller.abort();
      retryAqiAbortRef.current?.abort();
    };
  }, [fetchAqi, selectedCityId, geoCoords]);

  useEffect(() => {
    if (!aqiData) return;
    retryPlanAbortRef.current?.abort();
    const controller = new AbortController();
    void fetchPlan(aqiData, profile, controller.signal);
    return () => {
      controller.abort();
      retryPlanAbortRef.current?.abort();
    };
  }, [aqiData, profile, fetchPlan]);

  const handleRetryAqi = () => {
    retryAqiAbortRef.current?.abort();
    const controller = new AbortController();
    retryAqiAbortRef.current = controller;
    void fetchAqi(selectedCityId, geoCoords, controller.signal);
  };

  const handleRetryPlan = () => {
    if (!aqiData) return;
    retryPlanAbortRef.current?.abort();
    const controller = new AbortController();
    retryPlanAbortRef.current = controller;
    void fetchPlan(aqiData, profile, controller.signal);
  };

  const handleSelectCity = (cityId: string) => {
    setGeoCoords(null);
    setSelectedCityId(cityId);
  };

  const handleUseGeolocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setAqiError("Geolocation is not supported in this browser.");
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGeoLoading(false);
        setGeoCoords({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        });
        setSelectedCityId("geo");
      },
      () => {
        setGeoLoading(false);
        setAqiError(
          "Location permission was denied. Please choose a city from the dropdown."
        );
      },
      { timeout: 8000 }
    );
  };

  const handleTabKeyDown = (
    e: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") {
      nextIndex = (index + 1) % VAYU_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIndex = (index - 1 + VAYU_TABS.length) % VAYU_TABS.length;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = VAYU_TABS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const nextTab = VAYU_TABS[nextIndex];
      if (nextTab) {
        setActiveTab(nextTab.id);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  return {
    activeTab,
    setActiveTab,
    selectedCityId,
    geoLoading,
    aqiData,
    aqiLoading,
    aqiError,
    profile,
    setProfile,
    toggles,
    setToggles,
    commuteDistanceKm,
    setCommuteDistanceKm,
    plan,
    planLoading,
    planError,
    tabRefs,
    handleRetryAqi,
    handleRetryPlan,
    handleSelectCity,
    handleUseGeolocation,
    handleTabKeyDown,
  };
}
