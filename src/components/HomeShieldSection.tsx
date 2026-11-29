/**
 * Budget-aware Home Shield indoor air protection cards grouped by cost tier.
 */
"use client";

import { Home } from "lucide-react";
import type { HomeShieldHack } from "@/types";

const COST_TIER_STYLES: Record<"Zero-Cost" | "Low-Cost" | "Device", string> = {
  "Zero-Cost": "border-emerald-300 bg-emerald-50 text-emerald-900",
  "Low-Cost": "border-amber-300 bg-amber-50 text-amber-950",
  Device: "border-sky-300 bg-sky-50 text-sky-900",
};

interface HomeShieldSectionProps {
  hacks: HomeShieldHack[];
}

export function HomeShieldSection({ hacks }: HomeShieldSectionProps) {
  return (
    <section aria-labelledby="home-shield-heading">
      <div className="mb-3 flex items-center gap-2">
        <Home className="h-5 w-5 text-teal-700" aria-hidden="true" />
        <h2
          id="home-shield-heading"
          className="text-base font-bold text-slate-900"
        >
          Home Shield — Indoor Air Hacks
        </h2>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {hacks.map((hack) => (
          <article
            key={hack.title}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">{hack.title}</h3>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${COST_TIER_STYLES[hack.costTier]}`}
              >
                {hack.costTier}
              </span>
            </div>
            <p className="mt-2 text-xs font-medium text-slate-800">
              {hack.action}
            </p>
            <p className="mt-1.5 text-xs text-slate-600">
              <strong className="font-semibold text-slate-700">
                Why it works:
              </strong>{" "}
              {hack.whyItWorks}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}
