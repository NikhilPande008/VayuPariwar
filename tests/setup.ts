import "@testing-library/jest-dom";
import { createElement, type ReactNode } from "react";
import { expect, vi } from "vitest";
import type { AxeMatchers } from "vitest-axe";
import * as matchers from "vitest-axe/matchers";

expect.extend(matchers);

declare module "vitest" {
  interface Assertion<T> extends AxeMatchers {
    _typeBrand?: T;
  }
  interface AsymmetricMatchersContaining extends AxeMatchers {
    _asymmetricBrand?: unknown;
  }
}

if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub;
}

if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as typeof HTMLCanvasElement.prototype.getContext;
}

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children?: ReactNode }) =>
      createElement("div", { style: { width: 640, height: 240 } }, children),
  };
});
