import { createElement, type KeyboardEvent } from "react";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useVayuPariwar, VAYU_TABS } from "@/hooks/useVayuPariwar";
import {
  buildAqiContext,
  buildAqiQuery,
  getNextTabIndex,
  isAbortError,
  readJsonSafely,
} from "@/lib/ui/vayuClient";
import type { AqiApiResponse, FamilyPlanResponse } from "@/types";

function makeMockAqi(city: string, aqi: number, stationName: string): AqiApiResponse {
  return {
    city,
    lat: 28.6139,
    lon: 77.209,
    stationName,
    measuredAt: "2026-11-29T06:00:00.000Z",
    sourceType: "cpcb_waqi",
    sourceLabel: "Live CPCB Ground Station",
    pollutants: { pm25: 165, pm10: 215 },
    naqi: {
      aqi,
      category: aqi > 300 ? "Very Poor" : "Moderate",
      primaryPollutant: "pm25",
      subIndices: { pm25: aqi, pm10: 176 },
      dataCompleteness: "partial",
    },
    hourly: Array.from({ length: 24 }, (_, hour) => ({
      time: `2026-11-29T${String(hour).padStart(2, "0")}:00`,
      hour,
      pm25: hour >= 14 && hour <= 16 ? 70 : 180,
    })),
    safeWindow: {
      bestWindow: {
        startHour: 14,
        endHour: 17,
        label: "2:00 PM - 5:00 PM",
        avgPm25: 70,
      },
      peakWindow: {
        startHour: 7,
        endHour: 10,
        label: "7:00 AM - 10:00 AM",
        avgPm25: 180,
      },
      reductionPercent: 61,
    },
  };
}

function makeMockPlan(headline: string): FamilyPlanResponse {
  return {
    headline,
    memberPlans: [
      {
        role: "Daily Commuter",
        morning: "Wear an N95 respirator during morning traffic.",
        afternoon: "Step out in the 2:00 PM - 5:00 PM safe window.",
        evening: "Keep roadside windows shut after sunset.",
      },
    ],
    homeShieldHacks: [
      {
        title: "Wet Mop Floors",
        action: "Damp mop instead of dry sweeping.",
        costTier: "Zero-Cost",
        whyItWorks: "Prevents settled PM2.5 particles from resuspending.",
      },
    ],
    impactSummary: "Timing errands to the afternoon safe window cuts PM2.5 intake.",
  };
}

describe("useVayuPariwar hook & vayuClient helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("loads initial Delhi AQI and populates live AQI + personalized family plan state", async () => {
    const delhiAqi = makeMockAqi("Delhi", 342, "Anand Vihar, Delhi (CPCB)");
    const initialPlan = makeMockPlan("Delhi afternoon safe window plan");

    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("/api/plan")) {
        return new Response(JSON.stringify(initialPlan), { status: 200 });
      }
      return new Response(JSON.stringify(delhiAqi), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const { result } = renderHook(() => useVayuPariwar());

    expect(result.current.selectedCityId).toBe("delhi");
    expect(result.current.aqiLoading).toBe(true);

    await waitFor(() => {
      expect(result.current.aqiLoading).toBe(false);
    });

    expect(result.current.aqiError).toBeNull();
    expect(result.current.aqiData?.stationName).toBe("Anand Vihar, Delhi (CPCB)");
    expect(result.current.aqiData?.naqi.aqi).toBe(342);

    await waitFor(() => {
      expect(result.current.planLoading).toBe(false);
      expect(result.current.plan?.headline).toBe("Delhi afternoon safe window plan");
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/aqi?city=delhi",
      expect.objectContaining({ cache: "no-store" })
    );
  });

  it("cancels stale in-flight requests via AbortController on rapid city switching", async () => {
    const delhiSlow = makeMockAqi("Delhi", 390, "Slow Delhi Station");
    const puneFast = makeMockAqi("Pune", 132, "Shivajinagar, Pune");
    let resolveDelhi: ((res: Response) => void) | undefined;
    let delhiSignal: AbortSignal | undefined;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/plan")) {
          return Promise.resolve(
            new Response(JSON.stringify(makeMockPlan("Pune plan")), { status: 200 })
          );
        }
        if (url.includes("city=delhi")) {
          delhiSignal = init?.signal ?? undefined;
          return new Promise<Response>((resolve) => {
            resolveDelhi = resolve;
          });
        }
        return Promise.resolve(
          new Response(JSON.stringify(puneFast), { status: 200 })
        );
      })
    );

    const { result } = renderHook(() => useVayuPariwar());

    act(() => {
      result.current.handleSelectCity("pune");
    });

    expect(delhiSignal?.aborted).toBe(true);

    await waitFor(() => {
      expect(result.current.aqiLoading).toBe(false);
      expect(result.current.aqiData?.stationName).toBe("Shivajinagar, Pune");
    });

    // Resolve stale Delhi request after Pune succeeded — must never overwrite Pune
    await act(async () => {
      resolveDelhi?.(new Response(JSON.stringify(delhiSlow), { status: 200 }));
    });

    expect(result.current.selectedCityId).toBe("pune");
    expect(result.current.aqiData?.stationName).toBe("Shivajinagar, Pune");
    expect(result.current.aqiData?.naqi.aqi).toBe(132);
  });

  it("refreshes the personalized family plan when household profile pills are toggled", async () => {
    const delhiAqi = makeMockAqi("Delhi", 315, "RK Puram, Delhi");
    const planCalls: { members: string[] }[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("/api/plan")) {
          const parsed = JSON.parse(String(init?.body)) as {
            profile: { members: string[] };
          };
          planCalls.push({ members: parsed.profile.members });
          const hasSensitive = parsed.profile.members.includes(
            "respiratory_sensitive"
          );
          return new Response(
            JSON.stringify(
              makeMockPlan(
                hasSensitive
                  ? "Updated respiratory-sensitive family plan"
                  : "Baseline household plan"
              )
            ),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify(delhiAqi), { status: 200 });
      })
    );

    const { result } = renderHook(() => useVayuPariwar());

    await waitFor(() => {
      expect(result.current.plan?.headline).toBe("Baseline household plan");
    });
    expect(planCalls).toHaveLength(1);

    // Toggle adding respiratory_sensitive member pill
    act(() => {
      result.current.setProfile((prev) => ({
        ...prev,
        members: [...prev.members, "respiratory_sensitive"],
      }));
    });

    await waitFor(() => {
      expect(result.current.plan?.headline).toBe(
        "Updated respiratory-sensitive family plan"
      );
    });
    expect(planCalls).toHaveLength(2);
    expect(planCalls[1]?.members).toContain("respiratory_sensitive");
  });

  it("surfaces truthful error state when /api/aqi returns 503 and recovers cleanly on retry", async () => {
    const mumbaiRecovered = makeMockAqi("Delhi", 168, "Recovered Station");
    let shouldFailAqi = true;
    let shouldFailPlan = true;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes("/api/plan")) {
          if (shouldFailPlan) {
            return new Response(
              JSON.stringify({ error: "Gemini temporarily overloaded." }),
              { status: 503 }
            );
          }
          return new Response(
            JSON.stringify(makeMockPlan("Recovered family plan")),
            { status: 200 }
          );
        }

        if (shouldFailAqi) {
          return new Response(
            JSON.stringify({
              error: "All upstream air quality sources are unavailable.",
              code: "AQI_SOURCES_UNAVAILABLE",
            }),
            { status: 503 }
          );
        }
        return new Response(JSON.stringify(mumbaiRecovered), { status: 200 });
      })
    );

    const { result } = renderHook(() => useVayuPariwar());

    await waitFor(() => {
      expect(result.current.aqiLoading).toBe(false);
    });

    expect(result.current.aqiData).toBeNull();
    expect(result.current.aqiError).toBe(
      "All upstream air quality sources are unavailable."
    );
    expect(result.current.plan).toBeNull();

    // Calling handleRetryPlan while aqiData is null is a safe no-op
    act(() => {
      result.current.handleRetryPlan();
    });

    // Recover AQI on retry, while /api/plan initially fails then recovers on handleRetryPlan
    shouldFailAqi = false;
    act(() => {
      result.current.handleRetryAqi();
    });

    await waitFor(() => {
      expect(result.current.aqiLoading).toBe(false);
      expect(result.current.aqiData?.stationName).toBe("Recovered Station");
    });
    expect(result.current.aqiError).toBeNull();

    await waitFor(() => {
      expect(result.current.planLoading).toBe(false);
      expect(result.current.planError).toBe("Gemini temporarily overloaded.");
    });

    shouldFailPlan = false;
    act(() => {
      result.current.handleRetryPlan();
    });

    await waitFor(() => {
      expect(result.current.planLoading).toBe(false);
      expect(result.current.plan?.headline).toBe("Recovered family plan");
    });
    expect(result.current.planError).toBeNull();
  });

  it("handles geolocation lookup, denial, and tab keyboard navigation helpers", async () => {
    const geoAqi = makeMockAqi("Current Location", 145, "Nearest Geo Station");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes("/api/plan")) {
          return new Response(JSON.stringify(makeMockPlan("Geo plan")), {
            status: 200,
          });
        }
        return new Response(JSON.stringify(geoAqi), { status: 200 });
      })
    );

    const getCurrentPositionMock = vi.fn(
      (
        success: (pos: { coords: { latitude: number; longitude: number } }) => void
      ) => {
        success({ coords: { latitude: 18.5204, longitude: 73.8567 } });
      }
    );
    Object.defineProperty(navigator, "geolocation", {
      value: { getCurrentPosition: getCurrentPositionMock },
      configurable: true,
    });

    const { result } = renderHook(() => useVayuPariwar());
    await waitFor(() => expect(result.current.aqiLoading).toBe(false));

    act(() => {
      result.current.handleUseGeolocation();
    });

    await waitFor(() => {
      expect(result.current.selectedCityId).toBe("geo");
      expect(result.current.aqiData?.stationName).toBe("Nearest Geo Station");
    });

    // Keyboard tab navigation (End / Home / ArrowLeft) with real DOM buttons & focus
    const user = userEvent.setup();
    function TabHarness() {
      const { activeTab, tabRefs, handleTabKeyDown } = useVayuPariwar();
      return createElement(
        "div",
        { role: "tablist" },
        VAYU_TABS.map((tab, idx) =>
          createElement(
            "button",
            {
              key: tab.id,
              ref: (el: HTMLButtonElement | null) => {
                tabRefs.current[idx] = el;
              },
              type: "button",
              role: "tab",
              "aria-selected": activeTab === tab.id,
              onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) =>
                handleTabKeyDown(e, idx),
            },
            tab.label
          )
        )
      );
    }

    render(createElement(TabHarness));
    const planTab = screen.getByRole("tab", { name: "Safe-Window Family Plan" });
    const briefingTab = screen.getByRole("tab", {
      name: "Family Briefing & Copilot",
    });

    planTab.focus();
    await user.keyboard("{End}");
    expect(briefingTab).toHaveAttribute("aria-selected", "true");
    expect(briefingTab).toHaveFocus();

    await user.keyboard("{Home}");
    expect(planTab).toHaveAttribute("aria-selected", "true");
    expect(planTab).toHaveFocus();

    expect(buildAqiQuery("geo", { lat: 18.52, lon: 73.85 })).toBe(
      "lat=18.52&lon=73.85&city=Current%20Location"
    );
    expect(getNextTabIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(getNextTabIndex("Enter", 0, 3)).toBeNull();
    expect(isAbortError(new Error("other"))).toBe(false);
  });

  it("handles geolocation unsupported, permission denial, stale geolocation race cancellation, and non-JSON gateway errors", async () => {
    // 1. Non-JSON HTML 502 gateway response falls back cleanly without SyntaxError
    const htmlRes = new Response("<html>502 Bad Gateway</html>", { status: 502 });
    expect(await readJsonSafely(htmlRes)).toBeNull();

    const nullPollutantAqi: AqiApiResponse = {
      ...makeMockAqi("Pune", 110, "Pune Station"),
      pollutants: { pm25: 58, pm10: null },
    };
    const ctx = buildAqiContext(nullPollutantAqi);
    expect(ctx.pm25).toBe(58);
    expect(ctx.pm10).toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("<html>Gateway Timeout</html>", { status: 504 }))
    );

    Object.defineProperty(navigator, "geolocation", {
      value: undefined,
      configurable: true,
    });

    const { result } = renderHook(() => useVayuPariwar());
    await waitFor(() => expect(result.current.aqiLoading).toBe(false));
    expect(result.current.aqiError).toBe(
      "Failed to fetch live air quality readings."
    );

    // 2. Geolocation unsupported message
    act(() => {
      result.current.handleUseGeolocation();
    });
    expect(result.current.aqiError).toBe(
      "Geolocation is not supported in this browser."
    );

    // 3. Geolocation permission denied
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (
          _success: unknown,
          errorCb: (err: { code: number }) => void
        ) => {
          errorCb({ code: 1 });
        },
      },
      configurable: true,
    });

    act(() => {
      result.current.handleUseGeolocation();
    });
    expect(result.current.geoLoading).toBe(false);
    expect(result.current.aqiError).toContain("Location permission was denied");

    // 4. Stale geolocation success & error callbacks ignored when user manually switches city meanwhile
    let lateGeoSuccess:
      | ((pos: { coords: { latitude: number; longitude: number } }) => void)
      | undefined;
    let lateGeoError: ((err: { code: number }) => void) | undefined;
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (
          successCb: (pos: { coords: { latitude: number; longitude: number } }) => void,
          errorCb: (err: { code: number }) => void
        ) => {
          lateGeoSuccess = successCb;
          lateGeoError = errorCb;
        },
      },
      configurable: true,
    });

    let resolveSlowPlan: ((res: Response) => void) | undefined;
    let planCallCount = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: string | URL) => {
        if (String(input).includes("/api/plan")) {
          planCallCount += 1;
          if (planCallCount === 1) {
            return new Promise<Response>((resolve) => {
              resolveSlowPlan = resolve;
            });
          }
          return Promise.resolve(
            new Response(JSON.stringify(makeMockPlan("Mumbai fast plan")), {
              status: 200,
            })
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify(makeMockAqi("Mumbai", 120, "Colaba, Mumbai")),
            { status: 200 }
          )
        );
      })
    );

    act(() => {
      result.current.handleUseGeolocation();
    });
    expect(result.current.geoLoading).toBe(true);

    act(() => {
      result.current.handleSelectCity("mumbai");
    });
    expect(result.current.geoLoading).toBe(false);

    act(() => {
      lateGeoSuccess?.({ coords: { latitude: 28.61, longitude: 77.2 } });
      lateGeoError?.({ code: 1 });
    });

    await waitFor(() => expect(result.current.aqiLoading).toBe(false));
    expect(result.current.selectedCityId).toBe("mumbai");

    // Rapid profile toggle aborts slow first /api/plan call cleanly
    act(() => {
      result.current.setProfile((prev) => ({
        ...prev,
        hasHepaPurifier: !prev.hasHepaPurifier,
      }));
    });
    await act(async () => {
      resolveSlowPlan?.(
        new Response(JSON.stringify(makeMockPlan("Stale slow plan")), {
          status: 200,
        })
      );
    });
    await waitFor(() =>
      expect(result.current.plan?.headline).toBe("Mumbai fast plan")
    );
  });
});
