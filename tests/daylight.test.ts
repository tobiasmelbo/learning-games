import { describe, expect, it } from "vitest";
import { clockHour, hourFor, lighting, mix } from "../src/hub/daylight";

const channels = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const colourJump = (a: number, b: number) =>
  Math.max(...channels(a).map((v, i) => Math.abs(v - channels(b)[i]!)));

describe("daylight", () => {
  it("noon is the plain day look", () => {
    const l = lighting(12);
    expect(l.stars).toBe(0);
    expect(l.night).toBe(0);
    // A warm sun, the strongest light of the day.
    expect(l.light >> 16).toBeGreaterThanOrEqual(l.light & 255);
    for (const h of [7, 9, 15, 18])
      expect(l.lightIntensity).toBeGreaterThanOrEqual(lighting(h).lightIntensity);
    expect(l.dir[1]).toBeGreaterThan(0.8);
  });

  it("night has stars but stays light enough to play", () => {
    for (const h of [22, 0, 2, 4]) {
      const l = lighting(h);
      expect(l.stars).toBe(1);
      expect(l.hemiIntensity).toBeGreaterThanOrEqual(0.9);
      expect(l.lightIntensity).toBeGreaterThanOrEqual(0.5);
    }
  });

  it("changes smoothly: no jumps from one minute to the next, also over midnight", () => {
    for (let m = 0; m < 24 * 60; m++) {
      const a = lighting(m / 60);
      const b = lighting((m + 1) / 60);
      expect(Math.abs(a.lightIntensity - b.lightIntensity)).toBeLessThan(0.05);
      expect(Math.abs(a.stars - b.stars)).toBeLessThan(0.05);
      expect(colourJump(a.sky[1], b.sky[1])).toBeLessThan(8);
      expect(colourJump(a.fog, b.fog)).toBeLessThan(8);
    }
  });

  it("sun is in the east in the morning and the west in the evening", () => {
    expect(lighting(8).dir[0]).toBeGreaterThan(0.3);
    expect(lighting(16).dir[0]).toBeLessThan(-0.3);
    for (let h = 0; h < 24; h += 0.5) expect(lighting(h).dir[1]).toBeGreaterThan(0.25);
  });

  it("wraps hours and mixes colours", () => {
    expect(lighting(25)).toEqual(lighting(1));
    expect(lighting(-1)).toEqual(lighting(23));
    expect(mix(0x000000, 0xffffff, 0.5)).toBe(0x808080);
  });

  it("follows the real clock when the setting is auto", () => {
    const d = new Date(2026, 11, 23, 14, 30);
    expect(clockHour(d)).toBe(14.5);
    expect(hourFor("auto", d)).toBe(14.5);
    expect(hourFor(7, d)).toBe(7);
  });
});
