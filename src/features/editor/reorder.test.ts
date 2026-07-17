import { describe, expect, it } from "vitest";

import { computeReorder } from "./reorder";
import type { StudioNode } from "./useNodes";

const n = (id: string, order: number, extra: Partial<StudioNode> = {}): StudioNode => ({
  node_id: id,
  type: "scene",
  parent_id: "story1",
  order,
  updated_at: "2026-07-17T00:00:00Z",
  ...extra,
});

describe("computeReorder", () => {
  const nodes = [n("a", 1), n("b", 2), n("c", 3)];

  it("moving c before b yields midpoint of a and b", () => {
    expect(computeReorder(nodes, "c", "b")).toBe(1.5);
  });

  it("moving c before a (first) yields order below a", () => {
    expect(computeReorder(nodes, "c", "a")).toBe(0);
  });

  it("returns null for self-drop", () => {
    expect(computeReorder(nodes, "b", "b")).toBeNull();
  });

  it("returns null across different parents", () => {
    const mixed = [n("a", 1), n("x", 2, { parent_id: "story2" })];
    expect(computeReorder(mixed, "a", "x")).toBeNull();
  });

  it("returns null across different types", () => {
    const mixed = [n("a", 1), n("e", 2, { type: "event" })];
    expect(computeReorder(mixed, "a", "e")).toBeNull();
  });
});
