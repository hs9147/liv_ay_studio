import { describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));

import { StudioNode, nodeContent, nodeLabel, sceneGroups, workScenes } from "./useNodes";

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

// ── 작품 → 사건 → 씬 ───────────────────────────────────────────────────────
const scene = (id: string, order: number, title = id) =>
  node({ node_id: id, type: "scene", order, title }) as StudioNode;
const event = (id: string, order: number, sceneRefs: string[]) =>
  node({ node_id: id, type: "event", order, name: id, scene_refs: sceneRefs.map((n) => ({ node_id: n })) }) as StudioNode;
const work = (refs: string[]) =>
  node({ node_id: "nd_w", type: "work", refs: refs.map((n) => ({ node_id: n })) }) as StudioNode;

describe("sceneGroups", () => {
  it("씬이 자기 사건을 가리키는 쪽도 읽는다 — 실데이터가 그 모양이다", () => {
    // 실측: 이관해 온 작품에서 씬 123개 전부가 event_ref를 갖고 있었고, 사건 47개 중
    // scene_refs를 가진 것은 하나도 없었다. 앱 콘텐츠의 사건이 씬 목록을 안 든다.
    const s1 = node({ node_id: "nd_s1", type: "scene", order: 1, event_ref: "nd_e1" }) as StudioNode;
    const s2 = node({ node_id: "nd_s2", type: "scene", order: 0, event_ref: "nd_e1" }) as StudioNode;
    const e1 = node({ node_id: "nd_e1", type: "event", order: 0, name: "결전" }) as StudioNode;
    const groups = sceneGroups(work(["nd_e1", "nd_s1", "nd_s2"]), [s1, s2, e1]);

    expect(groups).toHaveLength(1);
    expect(groups[0].event?.node_id).toBe("nd_e1");
    // 사건이 순서를 안 적어 뒀으므로 씬 순서(order)로 선다.
    expect(groups[0].scenes.map((s) => s.node_id)).toEqual(["nd_s2", "nd_s1"]);
  });

  it("사건이 순서를 적어 뒀으면 그 순서를 쓴다 — 작가가 정한 것이다", () => {
    const s1 = node({ node_id: "nd_s1", type: "scene", order: 0, event_ref: "nd_e1" }) as StudioNode;
    const s2 = node({ node_id: "nd_s2", type: "scene", order: 1, event_ref: "nd_e1" }) as StudioNode;
    const e1 = event("nd_e1", 0, ["nd_s2", "nd_s1"]);
    const groups = sceneGroups(work(["nd_e1", "nd_s1", "nd_s2"]), [s1, s2, e1]);
    expect(groups[0].scenes.map((s) => s.node_id)).toEqual(["nd_s2", "nd_s1"]);
  });

  it("양쪽에 적혀 있어도 씬이 두 번 서지 않는다", () => {
    const s1 = node({ node_id: "nd_s1", type: "scene", order: 0, event_ref: "nd_e1" }) as StudioNode;
    const e1 = event("nd_e1", 0, ["nd_s1"]);
    const groups = sceneGroups(work(["nd_e1", "nd_s1"]), [s1, e1]);
    expect(groups[0].scenes).toHaveLength(1);
  });

  it("사건이 데려온 씬을 그 사건 집합으로 묶는다", () => {
    const all = [scene("nd_s1", 0), scene("nd_s2", 1), event("nd_e1", 0, ["nd_s1", "nd_s2"])];
    const groups = sceneGroups(work(["nd_e1"]), all);
    expect(groups).toHaveLength(1);
    expect(groups[0].event?.node_id).toBe("nd_e1");
    expect(groups[0].scenes.map((s) => s.node_id)).toEqual(["nd_s1", "nd_s2"]);
  });

  it("작품이 곧장 가리킨 씬은 맨 뒤 「사건 없음」 집합이다", () => {
    const all = [scene("nd_s1", 0), scene("nd_s9", 9), event("nd_e1", 0, ["nd_s1"])];
    const groups = sceneGroups(work(["nd_e1", "nd_s9"]), all);
    expect(groups.map((g) => g.event?.node_id ?? null)).toEqual(["nd_e1", null]);
    expect(groups[1].scenes.map((s) => s.node_id)).toEqual(["nd_s9"]);
  });

  it("두 사건이 같은 씬을 가리키면 첫 사건에만 둔다", () => {
    // 같은 씬이 두 번 서면 어느 쪽에서 고쳐야 하는지 화면이 답하지 못한다.
    const all = [scene("nd_s1", 0), event("nd_e1", 0, ["nd_s1"]), event("nd_e2", 1, ["nd_s1"])];
    const groups = sceneGroups(work(["nd_e1", "nd_e2"]), all);
    expect(groups.map((g) => g.scenes.map((s) => s.node_id))).toEqual([["nd_s1"], []]);
  });

  it("씬이 없는 사건도 집합으로 남는다 — 비었다는 것도 답이다", () => {
    const groups = sceneGroups(work(["nd_e1"]), [event("nd_e1", 0, [])]);
    expect(groups).toHaveLength(1);
    expect(groups[0].scenes).toEqual([]);
  });

  it("사건도 씬도 없으면 집합이 없다", () => {
    expect(sceneGroups(work([]), [])).toEqual([]);
  });
});

describe("workScenes", () => {
  it("사건이 데려온 씬도 함께 센다", () => {
    // 쇼츠 작품은 사건을 순서화한 것이다(스키마 §2.3) — 여태 그런 작품은 씬이 0이었다.
    const all = [scene("nd_s1", 0), event("nd_e1", 0, ["nd_s1"])];
    expect(workScenes(work(["nd_e1"]), all).map((s) => s.node_id)).toEqual(["nd_s1"]);
  });

  it("이어 붙이는 순서는 사건 순이 아니라 씬 순이다", () => {
    // 이미 낸 책의 차례가 사건 도입 때문에 바뀌면 안 된다.
    const all = [
      scene("nd_late", 5), scene("nd_early", 1),
      event("nd_e1", 0, ["nd_late"]), event("nd_e2", 1, ["nd_early"]),
    ];
    expect(workScenes(work(["nd_e1", "nd_e2"]), all).map((s) => s.node_id))
      .toEqual(["nd_early", "nd_late"]);
  });

  it("같은 씬을 두 번 가리켜도 한 번만 나온다", () => {
    const all = [scene("nd_s1", 0), event("nd_e1", 0, ["nd_s1"])];
    expect(workScenes(work(["nd_e1", "nd_s1"]), all)).toHaveLength(1);
  });
});
