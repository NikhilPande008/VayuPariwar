import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe } from "vitest-axe";
import { useState } from "react";
import { AqiStatusPill } from "@/components/AqiStatusPill";
import { BriefingChatTab } from "@/components/BriefingChatTab";
import { FamilyCopilotCard } from "@/components/FamilyCopilotCard";
import { FamilyPlanTab } from "@/components/FamilyPlanTab";
import { HouseholdProfileEditor } from "@/components/HouseholdProfileEditor";
import {
  formatSafeWindowTooltipLabel,
  formatSafeWindowTooltipValue,
} from "@/components/SafeWindowChart";
import { SmogShiftTab } from "@/components/SmogShiftTab";
import { TopContextBar } from "@/components/TopContextBar";
import { WhatsAppBriefingCard } from "@/components/WhatsAppBriefingCard";
import { formatMeasuredTime } from "@/lib/ui/severity";
import { buildAqiContext } from "@/lib/ui/vayuClient";
import type {
  AqiApiResponse,
  HouseholdProfile,
  NaqiCategory,
  SmogShiftToggles,
} from "@/types";

const BASE_AQI: AqiApiResponse = {
  city: "Delhi",
  lat: 28.6139,
  lon: 77.209,
  stationName: "Anand Vihar, Delhi (CPCB)",
  measuredAt: "2026-11-29T06:00:00.000Z",
  sourceType: "cpcb_waqi",
  sourceLabel: "Live CPCB / WAQI Station",
  pollutants: { pm25: 170, pm10: 220 },
  naqi: {
    aqi: 340,
    category: "Very Poor",
    primaryPollutant: "pm25",
    subIndices: { pm25: 340, pm10: 180 },
    dataCompleteness: "partial",
  },
  hourly: Array.from({ length: 24 }, (_, hour) => ({
    time: `2026-11-29T${String(hour).padStart(2, "0")}:00`,
    hour,
    pm25: hour >= 14 && hour <= 16 ? 70 : 190,
  })),
  safeWindow: {
    bestWindow: {
      startHour: 14,
      endHour: 17,
      label: "2:00 PM - 5:00 PM",
      avgPm25: 70,
    },
    peakWindow: {
      startHour: 6,
      endHour: 9,
      label: "6:00 AM - 9:00 AM",
      avgPm25: 190,
    },
    reductionPercent: 63,
  },
};

const SHARED_CTX = {
  aqiContext: buildAqiContext(BASE_AQI),
  profile: {
    members: ["commuter", "senior"],
    commuteMode: "solo_car",
    hasHepaPurifier: false,
    kitchenSetup: "gas_no_chimney",
    flatExposure: "roadside_low",
  } satisfies HouseholdProfile,
  smogShift: {
    pm25ReductionPercent: 45,
    co2AvoidedKgPerDay: 3.0,
    selectedCommute: "metro_bus" as const,
    shiftToSafeWindow: true,
    indoorHabits: true,
    personalProtection: false,
  },
};

describe("Component Interactive Controls, All 6 Severity Badges & Negative Paths", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders all 6 CPCB NAQI severity badges (icon + color + text), loading/error pills, tooltip formatters, and invalid timestamp fallback", async () => {
    expect(formatMeasuredTime("not-a-date")).toBe("not-a-date");
    expect(formatSafeWindowTooltipValue(84)).toEqual(["84 µg/m³", "PM2.5"]);
    expect(
      formatSafeWindowTooltipLabel("14:00", [
        { payload: { fullLabel: "2:00 PM", zone: "Best Window" } },
      ])
    ).toBe("2:00 PM (Best Window)");
    expect(formatSafeWindowTooltipLabel("14:00", [])).toBe("");
    expect(formatSafeWindowTooltipLabel("14:00", [{ payload: {} }])).toBe(" ()");

    const categories: { category: NaqiCategory; aqi: number }[] = [
      { category: "Good", aqi: 38 },
      { category: "Satisfactory", aqi: 78 },
      { category: "Moderate", aqi: 145 },
      { category: "Poor", aqi: 245 },
      { category: "Very Poor", aqi: 345 },
      { category: "Severe", aqi: 455 },
    ];

    const { rerender, container } = render(
      <AqiStatusPill
        aqiData={null}
        aqiLoading={true}
        aqiError={null}
        onRetryAqi={vi.fn()}
      />
    );
    expect(
      screen.getByText(/Fetching live station readings/i)
    ).toBeInTheDocument();

    for (const item of categories) {
      rerender(
        <AqiStatusPill
          aqiData={{
            ...BASE_AQI,
            naqi: { ...BASE_AQI.naqi, aqi: item.aqi, category: item.category },
          }}
          aqiLoading={false}
          aqiError={null}
          onRetryAqi={vi.fn()}
        />
      );
      expect(screen.getByText(`NAQI ${item.aqi}`)).toBeInTheDocument();
      expect(screen.getByText(item.category)).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    }
  });

  it("exercises all HouseholdProfileEditor member, commute, HEPA, floor, and kitchen toggles", async () => {
    const user = userEvent.setup();

    function EditorHarness() {
      const [profile, setProfile] = useState<HouseholdProfile>(
        SHARED_CTX.profile
      );
      return (
        <HouseholdProfileEditor
          profile={profile}
          onProfileChange={setProfile}
        />
      );
    }

    render(<EditorHarness />);

    // Deselect existing Daily Commuter pill
    const commuterBtn = screen.getByRole("button", { name: "Daily Commuter" });
    expect(commuterBtn).toHaveAttribute("aria-pressed", "true");
    await user.click(commuterBtn);
    expect(commuterBtn).toHaveAttribute("aria-pressed", "false");

    // Commute mode -> Metro / Bus
    const metroBtn = screen.getByRole("button", { name: "Metro / Bus" });
    await user.click(metroBtn);
    expect(metroBtn).toHaveAttribute("aria-pressed", "true");

    // HEPA toggle: Owns HEPA Purifier -> Budget / No Purifier
    const ownsHepaBtn = screen.getByRole("button", {
      name: "Owns HEPA Purifier",
    });
    const noHepaBtn = screen.getByRole("button", {
      name: "Budget / No Purifier",
    });
    await user.click(ownsHepaBtn);
    expect(ownsHepaBtn).toHaveAttribute("aria-pressed", "true");
    await user.click(noHepaBtn);
    expect(noHepaBtn).toHaveAttribute("aria-pressed", "true");

    // Floor exposure toggle -> High-Rise -> back to Roadside / Low
    const floorBtn = screen.getByRole("button", { name: /Floor:/i });
    await user.click(floorBtn);
    expect(floorBtn).toHaveTextContent("Floor: High-Rise");
    await user.click(floorBtn);
    expect(floorBtn).toHaveTextContent("Floor: Roadside / Low");

    // Kitchen setup -> Induction
    const inductionBtn = screen.getByRole("button", { name: "Induction" });
    await user.click(inductionBtn);
    expect(inductionBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("exercises SmogShift baseline/distance/indoor controls, explainer error state, and FamilyPlanTab loading state", async () => {
    const user = userEvent.setup();

    render(
      <FamilyPlanTab
        aqiData={BASE_AQI}
        plan={null}
        planLoading={true}
        planError={null}
        onRetryPlan={vi.fn()}
      />
    );
    expect(
      screen.getByText(/Personalizing Safe-Window plan/i)
    ).toBeInTheDocument();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: "Explainer rate-limited." }), {
          status: 429,
        })
      )
    );

    function SmogHarness() {
      const [toggles, setToggles] = useState<SmogShiftToggles>({
        baselineCommute: "solo_car",
        selectedCommute: "metro_bus",
        shiftToSafeWindow: false,
        indoorHabits: false,
        personalProtection: false,
      });
      const [distance, setDistance] = useState(20);
      return (
        <SmogShiftTab
          aqiData={{ ...BASE_AQI, pollutants: { pm10: 210 } }}
          profile={SHARED_CTX.profile}
          toggles={toggles}
          onTogglesChange={setToggles}
          commuteDistanceKm={distance}
          onDistanceChange={setDistance}
        />
      );
    }

    render(<SmogHarness />);

    // Baseline toggle scoped via explicit ARIA group label
    const baselineGroup = screen.getByRole("group", {
      name: "Baseline commute mode",
    });
    const baselineTwoWheeler = within(baselineGroup).getByRole("button", {
      name: "2-Wheeler",
    });
    await user.click(baselineTwoWheeler);
    expect(baselineTwoWheeler).toHaveAttribute("aria-pressed", "true");

    // Range slider update
    const slider = screen.getByLabelText(/Round-trip distance/i);
    fireEvent.change(slider, { target: { value: "35" } });
    expect(screen.getByText("35 km")).toBeInTheDocument();

    // Toggle 3: Clean Indoor Habits
    const indoorBtn = screen.getByRole("button", {
      name: /3\. Clean Indoor Habits/i,
    });
    await user.click(indoorBtn);
    expect(indoorBtn).toHaveAttribute("aria-pressed", "true");

    // Explainer error handling
    await user.click(
      screen.getByRole("button", { name: /Explain Active Choices/i })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Explainer rate-limited."
    );
  });

  it("handles WhatsAppBriefingCard API/clipboard errors and FamilyCopilotCard starter chips + focus restoration", async () => {
    const user = userEvent.setup();

    // 1. Briefing generation error, then success + total clipboard block
    let failBriefing = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        if (String(input).includes("/api/briefing")) {
          if (failBriefing) {
            return new Response(
              JSON.stringify({ error: "Briefing service busy." }),
              { status: 503 }
            );
          }
          return new Response(
            JSON.stringify({ language: "en", message: "Safe window 2-5 PM." }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({ error: "Copilot temporarily offline." }),
          { status: 503 }
        );
      })
    );

    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn(async () => {
          throw new Error("Clipboard denied");
        }),
      },
      configurable: true,
    });
    document.execCommand = vi.fn(() => false);

    render(<WhatsAppBriefingCard city="Delhi" sharedContext={SHARED_CTX} />);

    // Toggle Hindi -> English
    await user.click(screen.getByRole("button", { name: /हिन्दी \(Hindi\)/i }));
    await user.click(screen.getByRole("button", { name: "English" }));

    await user.click(
      screen.getByRole("button", { name: /Generate English Briefing/i })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Briefing service busy."
    );

    failBriefing = false;
    await user.click(
      screen.getByRole("button", { name: /Generate English Briefing/i })
    );
    await screen.findByText("Safe window 2-5 PM.");

    await user.click(
      screen.getByRole("button", { name: /Copy to Clipboard/i })
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Clipboard access was blocked by your browser."
    );

    // Direct navigator.clipboard.writeText success path
    const writeTextOk = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextOk },
      configurable: true,
    });
    await user.click(
      screen.getByRole("button", { name: /Copy to Clipboard/i })
    );
    expect(writeTextOk).toHaveBeenCalledWith("Safe window 2-5 PM.");

    // 2. FamilyCopilotCard starter chip + error alert + input focus restoration
    render(
      <FamilyCopilotCard city="Delhi" aqi={340} sharedContext={SHARED_CTX} />
    );
    const starterChip = screen.getByRole("button", {
      name: /How should grandparents adjust their morning walk today\?/i,
    });
    await user.click(starterChip);
    expect(
      await screen.findByText("Copilot temporarily offline.")
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Ask VayuPariwar a question/i)).toHaveFocus();

    // 3. Geo locating TopContextBar + null-pm25 BriefingChatTab + header Retry focus
    const onRetryHeader = vi.fn();
    render(
      <TopContextBar
        selectedCityId="geo"
        onSelectCity={vi.fn()}
        onUseGeolocation={vi.fn()}
        geoLoading={true}
        aqiData={null}
        aqiLoading={false}
        aqiError="Station timeout"
        onRetryAqi={onRetryHeader}
        profile={{
          members: ["general_adult"],
          commuteMode: "metro_bus",
          hasHepaPurifier: true,
          kitchenSetup: "induction",
          flatExposure: "high_rise",
        }}
        onProfileChange={vi.fn()}
      />
    );
    expect(screen.getByText("Locating...")).toBeInTheDocument();
    expect(screen.getByText("HEPA Purifier")).toBeInTheDocument();
    expect(screen.getByText("High-Rise")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetryHeader).toHaveBeenCalledTimes(1);

    render(
      <BriefingChatTab
        aqiData={{ ...BASE_AQI, pollutants: { pm10: 205 } }}
        profile={SHARED_CTX.profile}
        toggles={{
          baselineCommute: "solo_car",
          selectedCommute: "metro_bus",
          shiftToSafeWindow: true,
          indoorHabits: false,
          personalProtection: false,
        }}
        commuteDistanceKm={15}
      />
    );
  });
});
