/**
 * Client-side state and AbortController-guarded data orchestration hook for VayuPariwar.
 * Manages selected city/geolocation, live AQI fetching, personalized family plan fetching,
 * household profile, SmogShift toggles, and accessible tab keyboard navigation.
 */
"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import type {
  AqiApiResponse,
  FamilyPlanResponse,
  HouseholdProfile,
  SmogShiftToggles,
} from "@/types";
import {
  DEFAULT_PROFILE,
  DEFAULT_TOGGLES,
  VAYU_TABS,
  getErrorMessage,
  getNextTabIndex,
  isAbortError,
  requestFamilyPlan,
  requestLiveAqi,
  type TabId,
} from "@/lib/ui/vayuClient";

export { VAYU_TABS, type TabId };

export function useVayuPariwar() {
  const [activeTab, setActiveTab] = useState<TabId>("plan");
  const [selectedCityId, setSelectedCityId] = useState<string>("delhi");
  const [geoCoords, setGeoCoords] = useState<{ lat: number; lon: number } | null>(null);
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
  const geoRequestIdRef = useRef(0);

  useEffect(() => {
    return () => {
      geoRequestIdRef.current += 1;
    };
  }, []);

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
      setPlanError(null);
      try {
        const data = await requestLiveAqi(cityId, coords, signal);
        if (signal?.aborted) return;
        setAqiData(data);
      } catch (err) {
        if (isAbortError(err, signal)) return;
        setAqiData(null);
        setAqiError(
          getErrorMessage(err, "Live air quality data is currently unreachable.")
        );
      } finally {
        if (!signal?.aborted) setAqiLoading(false);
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
        const data = await requestFamilyPlan(currentAqi, currentProfile, signal);
        if (signal?.aborted) return;
        setPlan(data);
      } catch (err) {
        if (isAbortError(err, signal)) return;
        setPlan(null);
        setPlanError(getErrorMessage(err, "Could not load personalized AI plan."));
      } finally {
        if (!signal?.aborted) setPlanLoading(false);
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
    geoRequestIdRef.current += 1;
    setGeoLoading(false);
    setGeoCoords(null);
    setSelectedCityId(cityId);
  };

  const handleUseGeolocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setAqiError("Geolocation is not supported in this browser.");
      return;
    }
    const reqId = ++geoRequestIdRef.current;
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        if (reqId !== geoRequestIdRef.current) return;
        setGeoLoading(false);
        setGeoCoords({ lat: position.coords.latitude, lon: position.coords.longitude });
        setSelectedCityId("geo");
      },
      () => {
        if (reqId !== geoRequestIdRef.current) return;
        setGeoLoading(false);
        setAqiError(
          "Location permission was denied. Please choose a city from the dropdown."
        );
      },
      { timeout: 8000 }
    );
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const nextIndex = getNextTabIndex(e.key, index, VAYU_TABS.length);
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
