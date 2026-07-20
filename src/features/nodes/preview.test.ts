import { describe, expect, it } from "vitest";

import { deriveStateAt } from "./preview";
import { StudioNode } from "./useNodes";

function char(variables: unknown): StudioNode {
  return {
    node_id: "c", type: "character", owner_uid: "u", version: 1, order: 0, updated_at: "t", variables,
  } as StudioNode;
}

describe("deriveStateAt", () => {
  const c = char([
    { order: 0, delta: { emotion: { joy: 30 }, relationships: { x: { affection: 50 } } } },
    { order: 2, delta: { emotion: { joy: 70 } } },
    { order: 5, delta: { emotion: { joy: 90 }, relationships: { x: { affection: 10 } } } },
  ]);

  it("accumulates deltas up to (and including) the given order", () => {
    expect(deriveStateAt(c, 0)).toEqual({ emotion: { joy: 30 }, relationships: { x: { affection: 50 } } });
    expect(deriveStateAt(c, 2)).toEqual({ emotion: { joy: 70 }, relationships: { x: { affection: 50 } } });
    // order 5 deep-merges relationships.x
    expect(deriveStateAt(c, 5)).toEqual({ emotion: { joy: 90 }, relationships: { x: { affection: 10 } } });
  });

  it("returns empty for a character with no variables", () => {
    expect(deriveStateAt(char(undefined), 3)).toEqual({});
  });
});
