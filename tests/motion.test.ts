import { afterEach, describe, expect, it, vi } from "vitest";
import { reduceMotion } from "../src/ui/motion";

const device = (reduce: boolean) =>
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q }));

describe("the Animations setting (WCAG 2.3.3)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("off and on win over the device", () => {
    device(true);
    expect(reduceMotion("off")).toBe(false);
    device(false);
    expect(reduceMotion("on")).toBe(true);
  });
  it("follows the device when set to", () => {
    device(true);
    expect(reduceMotion("system")).toBe(true);
    device(false);
    expect(reduceMotion("system")).toBe(false);
  });
  it("animates where there is no device setting to ask", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(reduceMotion("system")).toBe(false);
  });
});
