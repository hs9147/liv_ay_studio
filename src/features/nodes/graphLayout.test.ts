// 관계도 배치 — 무엇이 한 집합이 되고, 그 집합이 어디에 앉는가.
//
// 배치는 눈으로만 확인하기 어려운 종류의 것이다. SVG를 거치지 않고 좌표를 본다.
import { describe, expect, it } from "vitest";

import { CELL, RING, groupByWork, placeGroups } from "./graphLayout";
import { StudioNode } from "./useNodes";

function node(id: string, type: string, over: Record<string, unknown> = {}): StudioNode {
  return {
    node_id: id, type, owner_uid: "u", version: 1, order: 0, updated_at: "t", ...over,
  } as StudioNode;
}

const character = (id: string, name: string) => node(id, "character", { static: { name } });
const work = (id: string, title: string, refs: string[], order = 0) =>
  node(id, "work", { title, order, refs: refs.map((r) => ({ node_id: r })) });

const RINA = character("nd_c1", "리나");
const SERA = character("nd_c2", "세라");
const LOOSE = character("nd_c3", "떠도는 인물");

const titles = (groups: ReturnType<typeof groupByWork>) =>
  groups.map((g) => [g.work?.title ?? null, g.members.map((m) => m.node_id)]);

describe("작품별 묶기", () => {
  it("작품이 가리키는 인물이 그 작품 집합이 된다", () => {
    const all = [RINA, SERA, work("nd_w", "달빛", ["nd_c1", "nd_c2"])];
    expect(titles(groupByWork([RINA, SERA], all))).toEqual([["달빛", ["nd_c1", "nd_c2"]]]);
  });

  it("어느 작품도 안 가리킨 인물은 맨 뒤 집합에 모인다", () => {
    // 작품들 사이에 끼면 빠뜨린 것처럼 보인다.
    const all = [RINA, LOOSE, work("nd_w", "달빛", ["nd_c1"])];
    expect(titles(groupByWork([RINA, LOOSE], all)))
      .toEqual([["달빛", ["nd_c1"]], [null, ["nd_c3"]]]);
  });

  it("집합 순서는 작가가 정한 작품 순서다", () => {
    const all = [
      RINA, SERA,
      work("nd_w2", "두 번째", ["nd_c2"], 1),
      work("nd_w1", "첫 번째", ["nd_c1"], 0),
    ];
    expect(titles(groupByWork([SERA, RINA], all)).map((g) => g[0]))
      .toEqual(["첫 번째", "두 번째"]);
  });

  it("여러 작품에 걸친 인물은 첫 작품에만 둔다 — 복제하면 관계선이 두 벌이 된다", () => {
    const all = [
      RINA,
      work("nd_w1", "첫 번째", ["nd_c1"], 0),
      work("nd_w2", "두 번째", ["nd_c1"], 1),
    ];
    const groups = groupByWork([RINA], all);
    expect(titles(groups)).toEqual([["첫 번째", ["nd_c1"]]]);
    expect(groups.flatMap((g) => g.members)).toHaveLength(1);
  });

  it("작품이 하나도 없으면 인물 전부가 한 집합이다", () => {
    expect(titles(groupByWork([RINA, SERA], [RINA, SERA])))
      .toEqual([[null, ["nd_c1", "nd_c2"]]]);
  });
});

describe("집합 배치", () => {
  const all = [
    RINA, SERA, LOOSE,
    work("nd_w1", "첫 번째", ["nd_c1"], 0),
    work("nd_w2", "두 번째", ["nd_c2"], 1),
  ];

  it("집합마다 다른 칸에 앉는다 — 두 집합이 겹치지 않는다", () => {
    const { clusters } = placeGroups(groupByWork([RINA, SERA, LOOSE], all));
    const centers = clusters.map((c) => `${c.cx},${c.cy}`);
    expect(new Set(centers).size).toBe(clusters.length);
  });

  it("혼자인 집합은 원에 걸지 않고 가운데 세운다", () => {
    const { clusters, positions } = placeGroups(groupByWork([RINA], all));
    expect(positions.get("nd_c1")).toEqual({ x: clusters[0].cx, y: clusters[0].cy });
  });

  it("여럿이면 집합 안에서 원을 이룬다", () => {
    const pair = [character("nd_a", "가"), character("nd_b", "나")];
    const withWork = [...pair, work("nd_w", "한 작품", ["nd_a", "nd_b"])];
    const { clusters, positions } = placeGroups(groupByWork(pair, withWork));
    const { cx, cy } = clusters[0];
    for (const id of ["nd_a", "nd_b"]) {
      const p = positions.get(id)!;
      expect(Math.hypot(p.x - cx, p.y - cy)).toBeCloseTo(RING);
    }
  });

  it("집합이 늘면 화면이 늘어난다 — 같은 칸에 더 밀어 넣지 않는다", () => {
    const one = placeGroups(groupByWork([RINA], all));
    const three = placeGroups(groupByWork([RINA, SERA, LOOSE], all));
    expect(one.width).toBe(CELL);
    expect(three.width).toBeGreaterThan(one.width);
    expect(three.height).toBeGreaterThanOrEqual(three.width / 2);
  });

  it("인물이 하나도 없어도 크기가 0이 되지 않는다", () => {
    // viewBox가 0이면 SVG가 통째로 사라진다.
    const empty = placeGroups([]);
    expect(empty.width).toBe(CELL);
    expect(empty.height).toBe(CELL);
  });
});
