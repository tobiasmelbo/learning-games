import { describe, expect, it } from "vitest";
import { items } from "../src/catalog";
import { terrainKind } from "../src/ui/components";

const kind = (id: string) => terrainKind(items.find((i) => i.id === id)!);

describe("terrain badges", () => {
  it("every mover is marked with where it goes", () => {
    for (const i of items.filter((i) => i.movement)) expect(terrainKind(i), i.id).not.toBeNull();
  });
  it("boats and fish: water; cars: road; birds: air; walkers: land", () => {
    expect(kind("creatures.fish")).toBe("water");
    expect(kind("tech.rowboat")).toBe("water");
    expect(kind("tech.taxi")).toBe("road");
    expect(kind("space.rover")).toBe("road");
    expect(kind("creatures.bee")).toBe("air");
    expect(kind("creatures.cat")).toBe("land");
  });
  it("road floors keep their road sign; other pieces get none", () => {
    expect(kind("city.road_straight")).toBe("road");
    expect(kind("basic.block_grass")).toBeNull();
  });
});
