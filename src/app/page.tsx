/**
 * Main VayuPariwar 3-tab client shell rendering the top context bar, WCAG 2.1 AA
 * tablist navigation, truthful loading/error gate, and dynamically loaded tab views.
 */
"use client";

import { useRef } from "react";
import dynamic from "next/dynamic";
import { AlertTriangle } from "lucide-react";
import { TopContextBar } from "@/components/TopContextBar";
import { TabNavigation } from "@/components/TabNavigation";
import { FamilyPlanTab } from "@/components/FamilyPlanTab";
import { useVayuPariwar } from "@/hooks/useVayuPariwar";

function TabSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading section"
      className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white"
    />
  );
}

const SmogShiftTab = dynamic(
  () => import("@/components/SmogShiftTab").then((mod) => mod.SmogShiftTab),
  { loading: TabSkeleton }
);

const BriefingChatTab = dynamic(
  () =>
    import("@/components/BriefingChatTab").then((mod) => mod.BriefingChatTab),
  { loading: TabSkeleton }
);

export default function HomePage() {
  const mainRef = useRef<HTMLElement | null>(null);
  const {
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
  } = useVayuPariwar();

  const onRetryLiveFetch = () => {
    handleRetryAqi();
    mainRef.current?.focus();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-teal-800 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:ring-2 focus:ring-white focus:outline-none"
      >
        Skip to main content
      </a>

      <TopContextBar
        selectedCityId={selectedCityId}
        onSelectCity={handleSelectCity}
        onUseGeolocation={handleUseGeolocation}
        geoLoading={geoLoading}
        aqiData={aqiData}
        aqiLoading={aqiLoading}
        aqiError={aqiError}
        onRetryAqi={handleRetryAqi}
        profile={profile}
        onProfileChange={setProfile}
      />

      <main
        ref={mainRef}
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-5xl px-4 py-6 focus:outline-none sm:px-6"
      >
        <TabNavigation
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onTabKeyDown={handleTabKeyDown}
          tabRefs={tabRefs}
        />

        {aqiLoading ? (
          <div
            role="status"
            aria-busy="true"
            aria-label="Loading live air quality data"
            className="space-y-4"
          >
            <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
              <div className="h-36 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          </div>
        ) : aqiError || !aqiData ? (
          <section
            role="alert"
            className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs"
          >
            <AlertTriangle
              className="mx-auto h-10 w-10 text-red-600"
              aria-hidden="true"
            />
            <h2 className="mt-3 text-lg font-bold text-slate-900">
              Unable to Load Live Air Quality Data
            </h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
              {aqiError ??
                "Both CPCB/WAQI and Open-Meteo data sources failed to respond. VayuPariwar never displays fabricated AQI metrics."}
            </p>
            <button
              type="button"
              onClick={onRetryLiveFetch}
              className="mt-5 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 focus-visible:outline-none"
            >
              Retry Live Fetch
            </button>
          </section>
        ) : (
          <div
            id={`panel-${activeTab}`}
            role="tabpanel"
            aria-labelledby={`tab-${activeTab}`}
            tabIndex={0}
            className="focus-visible:rounded-2xl focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:outline-none"
          >
            {activeTab === "plan" && (
              <FamilyPlanTab
                aqiData={aqiData}
                plan={plan}
                planLoading={planLoading}
                planError={planError}
                onRetryPlan={handleRetryPlan}
              />
            )}
            {activeTab === "smogshift" && (
              <SmogShiftTab
                key={aqiData.city}
                aqiData={aqiData}
                profile={profile}
                toggles={toggles}
                onTogglesChange={setToggles}
                commuteDistanceKm={commuteDistanceKm}
                onDistanceChange={setCommuteDistanceKm}
              />
            )}
            {activeTab === "briefing" && (
              <BriefingChatTab
                key={aqiData.city}
                aqiData={aqiData}
                profile={profile}
                toggles={toggles}
                commuteDistanceKm={commuteDistanceKm}
              />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
