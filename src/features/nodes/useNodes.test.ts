import { describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));

import { StudioNode, nodeContent, nodeLabel } from "./useNodes";

function node(partial: Partial<StudioNode> & Pick<StudioNode, "type">): StudioNode {
  return {
    node_id: "nd_1", owner_uid: "u", version: 1, order: 0, updated_at: "t", ...partial,
  } as StudioNode;
}

describe("nodeLabel", () => {
  it("picks the representative field per type", () => {
    expect(nodeLabel(node({ type: "character", static: { name: "리나" } }))).toBe("리나");
    expect(nodeLabel(node({ type: "work", title: "달빛" }))).toBe("달빛");
    expect(nodeLabel(node({ type: "event", name: "결전" }))).toBe("결전");
    expect(nodeLabel(node({ type: "asset", kind: "background" }))).toBe("background");
  });

  it("returns empty string when the field is missing", () => {
    expect(nodeLabel(node({ type: "scene" }))).toBe("");
  });
});

describe("nodeContent", () => {
  it("strips envelope fields, keeps content", () => {
    const c = nodeContent(node({ type: "work", title: "달빛", refs: [{ node_id: "x" }] }));
    expect(c).toEqual({ title: "달빛", refs: [{ node_id: "x" }] });
    expect("version" in c).toBe(false);
    expect("owner_uid" in c).toBe(false);
  });
});
