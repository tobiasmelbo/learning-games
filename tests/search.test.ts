import { describe, expect, it } from "vitest";
import { matches } from "../src/ui/search";

describe("bag search", () => {
  it("finds a name from any part of it, in any case", () => {
    expect(matches("Giant birthday cake", "cake")).toBe(true);
    expect(matches("Giant birthday cake", "BIRTH")).toBe(true);
    expect(matches("Giant birthday cake", "pie")).toBe(false);
  });
  it("needs every word typed, in any order", () => {
    expect(matches("Kjempebursdagskake", "kake kjempe")).toBe(true);
    expect(matches("Rundt bord", "bord stol")).toBe(false);
  });
  it("ignores accents, so a keyboard without å still finds it", () => {
    expect(matches("Blåbærbusk", "bla")).toBe(true);
    expect(matches("Ståltrapp", "stål")).toBe(true);
    expect(matches("Skøyter", "skoyter")).toBe(false); // ø is a letter of its own
  });
  it("matches everything when nothing is typed", () => {
    expect(matches("Sofa", "  ")).toBe(true);
  });
});
