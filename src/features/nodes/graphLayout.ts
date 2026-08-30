// 관계도 배치 — 인물을 작품별 집합으로 묶고, 집합마다 자기 자리를 준다.
//
// 노드는 작품에 종속되지 않는다(스키마 v3.0 — 작가 전체 범위, work는 큐레이션 단위).
// 그래서 인물을 한 원에 늘어놓으면 **다른 작품 인물이 한자리에 섞인다.** 선이 이어지지
// 않은 두 무리가 겹쳐 보이고, 어느 쪽이 어느 작품인지는 화면이 말해 주지 않는다.
//
// 여기 있는 것은 묶는 규칙과 좌표뿐이다 — 검사가 SVG를 거치지 않게. 한 인물이 여러
// 작품에 걸치면 **첫 작품**에 둔다(`worksOf`가 정하는 그 첫 작품이다). 양쪽에 복제하면
// 관계선이 두 벌이 되어, 없는 관계가 있는 것처럼 보인다.
import { StudioNode, worksOf } from "./useNodes";

export interface CharacterGroup {
  /** 이 집합의 작품. 어느 작품도 가리키지 않는 인물들은 null 집합에 모인다. */
  work: StudioNode | null;
  members: StudioNode[];
}

/** 집합 하나가 차지하는 칸. */
export const CELL = 220;
/** 칸 안에서 인물을 앉히는 원의 반지름. */
export const RING = 66;
/** 집합 테두리는 인물 원보다 한 겹 밖이다. */
export const CLUSTER_RADIUS = RING + 22;

export function groupByWork(characters: StudioNode[], all: StudioNode[]): CharacterGroup[] {
  const owner = worksOf(all);
  const groups = new Map<string, CharacterGroup>();
  const loose: StudioNode[] = [];

  for (const character of characters) {
    const work = owner.get(character.node_id)?.[0];
    if (!work) {
      loose.push(character);
      continue;
    }
    const group = groups.get(work.node_id) ?? { work, members: [] };
    group.members.push(character);
    groups.set(work.node_id, group);
  }

  // 작품 순서는 작가가 정한 순서(order)다. 소속 없는 인물은 언제나 맨 뒤 —
  // 아직 어디에도 못 넣은 것이 작품들 사이에 끼면 빠뜨린 것처럼 보이지 않는다.
  const ordered = [...groups.values()].sort(
    (a, b) => (a.work?.order ?? 0) - (b.work?.order ?? 0),
  );
  return loose.length > 0 ? [...ordered, { work: null, members: loose }] : ordered;
}

export interface Cluster extends CharacterGroup {
  cx: number;
  cy: number;
}

export interface Placement {
  clusters: Cluster[];
  positions: Map<string, { x: number; y: number }>;
  width: number;
  height: number;
}

/** 집합을 격자에 놓고, 집합 안에서 인물을 원형으로 앉힌다.
 *
 *  격자로 두는 까닭은 집합이 늘어도 자리가 예측되기 때문이다 — 집합끼리 원형으로
 *  놓으면 셋일 때와 넷일 때 인물이 통째로 움직여서, 작품 하나를 더한 것뿐인데
 *  작가는 관계도가 다시 짜였다고 읽는다. */
export function placeGroups(groups: CharacterGroup[]): Placement {
  const columns = Math.max(1, Math.ceil(Math.sqrt(groups.length)));
  const rows = Math.max(1, Math.ceil(groups.length / columns));
  const positions = new Map<string, { x: number; y: number }>();

  const clusters = groups.map((group, g) => {
    const cx = (g % columns) * CELL + CELL / 2;
    const cy = Math.floor(g / columns) * CELL + CELL / 2;
    group.members.forEach((member, i) => {
      // 혼자면 원에 걸지 않고 가운데 세운다 — 한 명짜리 집합이 한쪽으로 치우쳐 보인다.
      const angle = (2 * Math.PI * i) / group.members.length - Math.PI / 2;
      positions.set(member.node_id, group.members.length === 1
        ? { x: cx, y: cy }
        : { x: cx + RING * Math.cos(angle), y: cy + RING * Math.sin(angle) });
    });
    return { ...group, cx, cy };
  });

  return { clusters, positions, width: columns * CELL, height: rows * CELL };
}
