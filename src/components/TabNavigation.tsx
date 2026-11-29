/**
 * Accessible WCAG 2.1 AA 3-tab navigation bar supporting roving tabindex
 * and ArrowLeft / ArrowRight / Home / End keyboard navigation.
 */
"use client";

import type { KeyboardEvent, MutableRefObject } from "react";
import {
  CalendarClock,
  MessageSquareHeart,
  SlidersHorizontal,
} from "lucide-react";
import { VAYU_TABS, type TabId } from "@/hooks/useVayuPariwar";

interface TabNavigationProps {
  activeTab: TabId;
  onSelectTab: (id: TabId) => void;
  onTabKeyDown: (e: KeyboardEvent<HTMLButtonElement>, index: number) => void;
  tabRefs: MutableRefObject<(HTMLButtonElement | null)[]>;
}

function TabIcon({ id }: { id: TabId }) {
  const cls = "h-4 w-4 shrink-0";
  if (id === "plan") return <CalendarClock className={cls} aria-hidden="true" />;
  if (id === "smogshift") {
    return <SlidersHorizontal className={cls} aria-hidden="true" />;
  }
  return <MessageSquareHeart className={cls} aria-hidden="true" />;
}

export function TabNavigation({
  activeTab,
  onSelectTab,
  onTabKeyDown,
  tabRefs,
}: TabNavigationProps) {
  return (
    <nav aria-label="Primary sections" className="mb-6">
      <div
        role="tablist"
        aria-label="VayuPariwar Assistant Sections"
        className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs"
      >
        {VAYU_TABS.map((tab, idx) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(e) => onTabKeyDown(e, idx)}
              className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 focus-visible:outline-none sm:text-sm ${
                selected
                  ? "bg-teal-700 text-white shadow-xs"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              <TabIcon id={tab.id} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
