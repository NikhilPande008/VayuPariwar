# VayuPariwar — Product Architecture

## 1. Product Vision & Challenge Alignment
**VayuPariwar** is a GenAI-powered Urban Air Quality Assistant built for Indian families navigating severe winter smog and urban air pollution (**PromptWars Virtual Challenge 06**). Rather than showing passive AQI numbers, it combines **real-time Indian air quality data**, **deterministic exposure/emission math**, and **schema-constrained GenAI guidance (`gemini-3.1-flash-lite`)** to answer three daily questions:

1. **When** is it safest for each family member to step outside? (*Safe-Window Planner*)
2. **What** is the direct health and environmental impact of our daily choices? (*SmogShift Simulator*)
3. **How** do we protect our home and get the whole family—including reluctant seniors and busy commuters—on board? (*Multi-Gen Family Care*)

### Alignment with PromptWars Challenge 06
| Challenge Requirement | VayuPariwar Implementation |
| :--- | :--- |
| **Low-Emission Daily Routines** | 24-hour Safe-Window timeline (`06:00–21:00`) + timing-aware commute and errand swaps. |
| **Indoor Air Quality Management** | Budget-aware Home Shield actions (`Zero-Cost`, `Low-Cost`, `Device`: wet-mopping, cross-ventilation timers, kitchen exhaust habits, HEPA/DIY guidance). |
| **Sustainable Alternatives & Direct Impact** | Interactive SmogShift toggles with deterministic PM2.5 exposure reduction (%) and CO2 avoided (kg/day), paired with plain-English AI explanations. |
| **Personalization & Indian Context** | Multi-generational household profile builder (Commuter, Child, Senior, Respiratory Sensitivity) + 8 Indian cities & geolocation + English/Hindi (`lang="hi"`) WhatsApp briefings. |
| **Real-Time Data (No Dummy Metrics)** | Live CPCB (via WAQI) station readings with visible station name, timestamp, explicit `Fallback: Open-Meteo Model` badge, and truthful HTTP `503` Retry UI. |

---

## 2. Household Profile Model
VayuPariwar models an entire **household** using accessible native `<button>` toggle pills (`aria-pressed`):

* **Household Members (Multi-select; defaults to `General Adult Household` when none selected):**
  * **Daily Commuter:** 2-Wheeler, Solo Car, Carpool, Metro / Bus, or Work-from-Home (WFH)
  * **Young Children (0–12 yrs):** School commute & outdoor play adjustments
  * **Senior Citizens (60+ yrs):** Morning walk habits & cardiopulmonary sensitivity
  * **Respiratory Sensitivity:** Asthma/allergies triggering stricter exposure precautions
* **Home Environment:**
  * **Air Purification:** Owns HEPA Purifier vs. Budget / No Purifier
  * **Kitchen Setup:** Gas (No Chimney), Gas + Chimney, or Induction
  * **Flat Exposure:** Roadside / Low Floor vs. High-Rise

---

## 3. Core Functional Modules

### Persistent Top Context Bar
* **Location Selector:** Browser geolocation (`Locate`) + quick-select Indian cities (Delhi, Pune, Mumbai, Bengaluru, Kolkata, Lucknow, Gurugram, Noida).
* **Truthful Live AQI Pill:** Displays Indian National AQI (NAQI), severity category (`Good`, `Satisfactory`, `Moderate`, `Poor`, `Very Poor`, `Severe`) paired with color + icon + text label, primary pollutant (`PM2.5`, `PM10`, `NO2`, `O3`, or `CO` with matching `µg/m³` or `mg/m³` unit), exact monitoring station name, data source badge, and measurement timestamp.
* **Household Profile Bar:** Collapsible pill editor (`aria-expanded`, `aria-controls`) that refreshes the Safe-Window plan when changed while cancelling stale in-flight requests via `AbortController`.

### Tab 1: Safe-Window Family Plan
* **24-Hour Safe-Window Timeline:** Recharts bar chart of hourly PM2.5 levels highlighting:
  * **Best Waking Window:** Lowest 3-hour rolling PM2.5 window during waking hours (`06:00–21:00`).
  * **Peak Smog Warning:** Highest 3-hour rolling PM2.5 window across the 24-hour cycle.
* **Role-Based Action Cards:** Individual cards per household role with Morning, Afternoon, and Evening guidance.
* **Home Shield (Indoor Air Hacks):** Prioritized indoor air protection cards badged by cost tier (`Zero-Cost`, `Low-Cost`, `Device`) tailored to the household's purifier ownership, kitchen setup, and floor exposure.

### Tab 2: SmogShift Interactive Simulator
* **One-Tap Daily Choice Toggles:**
  1. **Commute Mode Swap:** Baseline (`Solo Car` / `2-Wheeler`) $\rightarrow$ `Solo Car`, `2-Wheeler`, `Carpool`, `Metro / Bus`, or `Work From Home` + round-trip distance slider (`5–50 km`).
  2. **Shift Outdoor Timing:** Peak smog hours $\rightarrow$ today's cleanest Safe Window.
  3. **Clean Indoor Habits:** Exhaust + lid-on cooking + skip incense/dhoop.
  4. **N95 + Draft Sealing:** Fitted N95 respirator outdoors + door draft sealing during smog peaks.
* **Instant Impact Meters (Deterministic `useMemo`):**
  * **Personal PM2.5 Inhalation Reduced (%)** (capped at `95%`)
  * **Community CO2 Avoided (kg/day)** (using India GHG transport emission factors)
* **GenAI "Why This Matters Today" Explainer:** On-demand grounded explanation via `/api/chat` (`mode: "smogshift_explain"`).

### Tab 3: Family Briefing & Copilot
* **WhatsApp Family Briefing:** One-click generator with an **English / हिन्दी (Hindi)** toggle (`lang="en"` / `lang="hi"`), clipboard copy with `execCommand` fallback, and `aria-live="polite"` feedback.
* **Family Air Copilot:** Context-grounded Q&A assistant (`<= 300` sanitized characters) with starter question chips.

---

## 4. UX, Accessibility & Truthful UI Standards
* **Focused 3-Tab Layout:** Single persistent top context bar + 3 keyboard-navigable (`ArrowLeft`, `ArrowRight`, `Home`, `End`) `role="tab"` panels with dynamic code-splitting on non-default tabs.
* **Truthful Status Reporting:** Never renders hardcoded or dummy AQI metrics. Primary ground station outages fall back to Open-Meteo with `Fallback: Open-Meteo Model`; total upstream failure returns HTTP `503` with a Retry button.
* **WCAG 2.1 AA Accessibility:** Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<section>`), skip-to-content link, logical `h1` $\rightarrow$ `h2` $\rightarrow$ `h3` hierarchy, color + icon + text severity indicators, `:focus-visible` rings, `aria-live="polite"` dynamic regions, and `prefers-reduced-motion` support.
