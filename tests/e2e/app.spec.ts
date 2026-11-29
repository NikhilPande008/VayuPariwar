import { expect, test, type Page } from "@playwright/test";
import type { AqiApiResponse, FamilyPlanResponse } from "../../src/types";

declare global {
  interface Window {
    __cspViolations?: string[];
  }
}

function buildAqiFixture(
  city: string,
  aqi: number,
  category: AqiApiResponse["naqi"]["category"],
  stationName: string
): AqiApiResponse {
  return {
    city,
    lat: 28.6139,
    lon: 77.209,
    stationName,
    measuredAt: "2026-11-29T06:00:00.000Z",
    sourceType: "cpcb_waqi",
    sourceLabel: "Live CPCB / WAQI",
    pollutants: { pm25: aqi > 300 ? 185 : 68, pm10: aqi > 300 ? 240 : 112 },
    naqi: {
      aqi,
      category,
      primaryPollutant: "pm25",
      subIndices: { pm25: aqi, pm10: aqi > 300 ? 193 : 108 },
      dataCompleteness: "partial",
    },
    hourly: Array.from({ length: 24 }, (_, hour) => ({
      time: `2026-11-29T${String(hour).padStart(2, "0")}:00`,
      hour,
      pm25: hour >= 14 && hour <= 16 ? 72 : 195,
    })),
    safeWindow: {
      bestWindow: {
        startHour: 14,
        endHour: 17,
        label: "2:00 PM - 5:00 PM",
        avgPm25: 72,
      },
      peakWindow: {
        startHour: 6,
        endHour: 9,
        label: "6:00 AM - 9:00 AM",
        avgPm25: 195,
      },
      reductionPercent: 63,
    },
  };
}

function buildPlanFixture(headline: string): FamilyPlanResponse {
  return {
    headline,
    memberPlans: [
      {
        role: "Daily Commuter",
        morning: "Wear a fitted N95 respirator during morning traffic.",
        afternoon: "Schedule outdoor errands between 2:00 PM and 5:00 PM.",
        evening: "Keep roadside windows closed after 7:00 PM.",
      },
    ],
    homeShieldHacks: [
      {
        title: "Wet Microfiber Mopping",
        action: "Damp-mop floors instead of dry sweeping.",
        costTier: "Zero-Cost",
        whyItWorks: "Prevents settled PM2.5 particles from resuspending indoors.",
      },
    ],
    impactSummary:
      "Shifting outdoor errands to 2:00 PM - 5:00 PM cuts PM2.5 exposure by 63%.",
  };
}

async function installDeterministicApiMocks(page: Page) {
  const delhiFixture = buildAqiFixture(
    "Delhi",
    342,
    "Very Poor",
    "Anand Vihar, Delhi (CPCB)"
  );
  const puneFixture = buildAqiFixture(
    "Pune",
    128,
    "Moderate",
    "Shivajinagar, Pune (CPCB)"
  );

  await page.route("**/api/aqi**", async (route) => {
    const url = route.request().url();
    const payload = url.includes("city=pune") ? puneFixture : delhiFixture;
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "cache-control": "no-store, max-age=0" },
      body: JSON.stringify(payload),
    });
  });

  await page.route("**/api/plan", async (route) => {
    const bodyText = route.request().postData() ?? "{}";
    const parsed = JSON.parse(bodyText) as {
      aqiContext?: { city?: string };
      profile?: { members?: string[] };
    };
    const hasRespiratory = parsed.profile?.members?.includes(
      "respiratory_sensitive"
    );
    const city = parsed.aqiContext?.city ?? "Delhi";
    const headline = hasRespiratory
      ? `${city}: Respiratory-sensitive afternoon safe window plan`
      : `${city}: Afternoon 2:00 PM - 5:00 PM safe window plan`;

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(buildPlanFixture(headline)),
    });
  });

  await page.route("**/api/briefing", async (route) => {
    const bodyText = route.request().postData() ?? "{}";
    const parsed = JSON.parse(bodyText) as { language?: "en" | "hi" };
    const isHindi = parsed.language === "hi";
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        language: isHindi ? "hi" : "en",
        message: isHindi
          ? "नमस्ते परिवार! आज दोपहर 2:00 से 5:00 बजे तक सुरक्षित समय है।"
          : "Hello family! Today's safe window is 2:00 PM - 5:00 PM.",
      }),
    });
  });

  await page.route("**/api/chat", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        reply:
          "Use the 2:00 PM - 5:00 PM safe window and wear an N95 mask outdoors.",
      }),
    });
  });
}

test.describe("VayuPariwar Production E2E Suite", () => {
  test("verifies zero console/CSP errors, live AQI, city & profile reactivity, click/keyboard tabs, SmogShift math, and Hindi WhatsApp copy", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener("securitypolicyviolation", (event) => {
        window.__cspViolations?.push(event.violatedDirective);
      });
    });

    await installDeterministicApiMocks(page);

    // 1 & 2. Load production page, verify security headers, live AQI badge, station name, NAQI, and severity label
    const rootResponse = await page.goto("/");
    expect(rootResponse?.status()).toBe(200);
    expect(rootResponse?.headers()["content-security-policy"]).toBeTruthy();
    expect(rootResponse?.headers()["x-frame-options"]).toBe("DENY");
    expect(rootResponse?.headers()["x-content-type-options"]).toBe("nosniff");
    expect(rootResponse?.headers()["x-powered-by"]).toBeUndefined();

    await expect(page.getByText("NAQI 342")).toBeVisible();
    await expect(page.getByText("Very Poor")).toBeVisible();
    await expect(page.getByText("Anand Vihar, Delhi (CPCB)")).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Delhi: Afternoon 2:00 PM - 5:00 PM safe window plan",
      })
    ).toBeVisible();

    // Verify skip-to-content link moves keyboard focus directly to <main id="main-content">
    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "Skip to main content" });
    await expect(skipLink).toBeFocused();
    await skipLink.press("Enter");
    await expect(page.locator("#main-content")).toBeFocused();

    // 3. Switching cities updates the context bar cleanly
    await page.getByLabel("Select Indian City").selectOption("pune");
    await expect(page.getByText("Shivajinagar, Pune (CPCB)")).toBeVisible();
    await expect(page.getByText("NAQI 128")).toBeVisible();
    await expect(page.getByText("Moderate")).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "Pune: Afternoon 2:00 PM - 5:00 PM safe window plan",
      })
    ).toBeVisible();

    // 4. Toggling household profile pills updates the Safe-Window plan
    await page.getByRole("button", { name: "Edit Household" }).click();
    const respiratoryPill = page.getByRole("button", {
      name: "Respiratory Sensitivity",
    });
    await expect(respiratoryPill).toHaveAttribute("aria-pressed", "false");
    await respiratoryPill.click();
    await expect(respiratoryPill).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("heading", {
        name: "Pune: Respiratory-sensitive afternoon safe window plan",
      })
    ).toBeVisible();
    await page.getByRole("button", { name: "Done" }).click();

    // 5. Navigating all 3 tabs via both keyboard (ArrowRight / ArrowLeft) and click
    const planTab = page.getByRole("tab", { name: "Safe-Window Family Plan" });
    const smogTab = page.getByRole("tab", { name: "SmogShift Simulator" });
    const briefingTab = page.getByRole("tab", {
      name: "Family Briefing & Copilot",
    });

    await planTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(smogTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toHaveAttribute(
      "id",
      "panel-smogshift"
    );

    await page.keyboard.press("ArrowRight");
    await expect(briefingTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel")).toHaveAttribute(
      "id",
      "panel-briefing"
    );

    await page.keyboard.press("ArrowLeft");
    await expect(smogTab).toHaveAttribute("aria-selected", "true");

    // 6. Toggling SmogShift choices recalculates PM2.5 reduction and CO2 avoided instantly
    await expect(page.getByTestId("pm25-reduction-value")).toHaveText("0%");
    await expect(page.getByTestId("co2-avoided-value")).toContainText("0.00");

    const smogPanel = page.getByRole("tabpanel", {
      name: "SmogShift Simulator",
    });
    await smogPanel
      .getByRole("group", { name: "Target commute mode" })
      .getByRole("button", { name: "Metro / Bus" })
      .click();
    await expect(page.getByTestId("co2-avoided-value")).toContainText("3.00");

    await page.getByRole("button", { name: /2\. Shift Outdoor Timing/i }).click();
    await page.getByRole("button", { name: /4\. N95 \+ Draft Sealing/i }).click();

    const reductionText =
      (await page.getByTestId("pm25-reduction-value").textContent()) ?? "0%";
    const reductionPct = Number.parseInt(reductionText.replace("%", ""), 10);
    expect(reductionPct).toBeGreaterThan(50);

    // 7. Click to Family Briefing & Copilot tab, switch WhatsApp briefing to Hindi (lang="hi"), and verify copy feedback
    await briefingTab.click();
    await expect(briefingTab).toHaveAttribute("aria-selected", "true");

    await page.getByRole("button", { name: "हिन्दी (Hindi)" }).click();
    await page.getByRole("button", { name: "Generate Hindi Briefing" }).click();

    const hindiBriefing = page.getByText(/नमस्ते परिवार!/);
    await expect(hindiBriefing).toBeVisible();
    await expect(hindiBriefing).toHaveAttribute("lang", "hi");

    await page.getByRole("button", { name: "Copy to Clipboard" }).click();
    await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible();
    await expect(
      page.getByText("Briefing copied to clipboard.")
    ).toBeAttached();

    // Ask Family Air Copilot a follow-up question and verify focus stays in input
    const copilotInput = page.getByLabel("Ask VayuPariwar a question");
    await copilotInput.fill("Should seniors skip their 7 AM park walk?");
    await page.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(
      page.getByText(
        "Use the 2:00 PM - 5:00 PM safe window and wear an N95 mask outdoors."
      )
    ).toBeVisible();
    await expect(copilotInput).toBeFocused();

    // Verify zero browser console errors, zero uncaught page errors, and zero CSP violations
    const cspViolations = await page.evaluate(
      () => window.__cspViolations ?? []
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("renders truthful 503 error state with zero dummy AQI values and recovers cleanly on Retry", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener("securitypolicyviolation", (event) => {
        window.__cspViolations?.push(event.violatedDirective);
      });
    });

    let aqiAttempts = 0;
    const delhiRecovered = buildAqiFixture(
      "Delhi",
      342,
      "Very Poor",
      "Anand Vihar, Delhi (CPCB)"
    );

    await page.route("**/api/aqi**", async (route) => {
      aqiAttempts += 1;
      if (aqiAttempts === 1) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: "All upstream air quality sources are unavailable.",
            code: "AQI_SOURCES_UNAVAILABLE",
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(delhiRecovered),
      });
    });

    await page.route("**/api/plan", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildPlanFixture("Recovered Delhi Safe-Window Plan")
        ),
      });
    });

    await page.goto("/");

    // 8. Truthful 503 error state with zero dummy/hardcoded AQI metrics
    await expect(
      page.getByRole("heading", {
        name: "Unable to Load Live Air Quality Data",
      })
    ).toBeVisible();
    await expect(
      page.getByText("All upstream air quality sources are unavailable.")
    ).toBeVisible();
    await expect(page.getByText(/NAQI \d+/)).toHaveCount(0);

    // Working Retry button restores live AQI and plan
    await page.getByRole("button", { name: "Retry Live Fetch" }).click();
    await expect(page.getByText("Anand Vihar, Delhi (CPCB)")).toBeVisible();
    await expect(page.getByText("NAQI 342")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Recovered Delhi Safe-Window Plan" })
    ).toBeVisible();

    const cspViolations = await page.evaluate(
      () => window.__cspViolations ?? []
    );
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("displays Open-Meteo fallback badge and recovers AI Family Plan on Retry Plan without losing Safe-Window chart", async ({
    page,
  }) => {
    const fallbackFixture: AqiApiResponse = {
      ...buildAqiFixture(
        "Delhi",
        285,
        "Poor",
        "Delhi (Open-Meteo Air Quality Model)"
      ),
      sourceType: "fallback_model",
      sourceLabel: "Fallback: Open-Meteo Model",
    };

    let planAttempts = 0;
    await page.route("**/api/aqi**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(fallbackFixture),
      });
    });

    await page.route("**/api/plan", async (route) => {
      planAttempts += 1;
      if (planAttempts === 1) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: "AI service temporarily busy.",
            code: "AI_NOT_CONFIGURED",
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          buildPlanFixture("Recovered Plan with Fallback Model")
        ),
      });
    });

    await page.goto("/");

    await expect(page.getByText("Fallback: Open-Meteo Model")).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "24-Hour Safe-Window Timeline (Hourly PM2.5)",
      })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", {
        name: "AI Family Plan Temporarily Unavailable",
      })
    ).toBeVisible();

    await page.getByRole("button", { name: "Retry Plan" }).click();
    await expect(
      page.getByRole("heading", { name: "Recovered Plan with Fallback Model" })
    ).toBeVisible();
  });
});
