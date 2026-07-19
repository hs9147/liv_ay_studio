import { describe, expect, it } from "vitest";

import { computeOrder } from "./reorder";
import { StudioNode } from "./useNodes";

function n(id: string, order: number): StudioNode {
  return { node_id: id, type: "scene", owner_uid: "u", version: 1, order, updated_at: "t" };
}

const list = [n("a", 0), n("b", 10), n("c", 20)];

describe("computeOrder", () => {
  it("inserts midway before the target", () => {
    expect(computeOrder(list, "c", "b")).toBe(5); // between a(0) and b(10)
  });

  it("moving before the first uses (target-2 .. target) midpoint", () => {
    expect(computeOrder(list, "c", "a")).toBe(-1); // between (0-2) and a(0)
  });

  it("returns null for no-op moves", () => {
    expect(computeOrder(list, "a", "a")).toBeNull();
    expect(computeOrder(list, "a", "b")).toBeNull(); // a already right before b
  });

  it("handles a dragged id not in the list", () => {
    expect(computeOrder(list, "x", "b")).toBe(5); // between a(0) and b(10)
  });
});
