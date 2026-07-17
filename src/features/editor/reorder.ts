import type { StudioNode } from "./useNodes";

// 형제 노드(같은 parent_id·같은 type) 사이에서 dragged를 target '앞'으로 옮길 때의
// 새 order 값을 계산한다. 중간값 삽입 — 단일 PATCH로 순서 변경 (순수 함수, 테스트 대상).
// null 반환 = 이동 불가(형제 아님/동일 위치) → 호출측은 무시한다.
export function computeReorder(
  nodes: StudioNode[],
  draggedId: string,
  targetId: string,
): number | null {
  if (draggedId === targetId) return null;
  const dragged = nodes.find((n) => n.node_id === draggedId);
  const target = nodes.find((n) => n.node_id === targetId);
  if (!dragged || !target) return null;
  if (dragged.parent_id !== target.parent_id || dragged.type !== target.type) return null;

  const siblings = nodes
    .filter((n) => n.parent_id === target.parent_id && n.type === target.type && n.node_id !== draggedId)
    .sort((a, b) => a.order - b.order);
  const targetIdx = siblings.findIndex((n) => n.node_id === targetId);
  if (targetIdx < 0) return null;

  const prev = siblings[targetIdx - 1];
  const newOrder = prev ? (prev.order + target.order) / 2 : target.order - 1;
  if (newOrder === dragged.order) return null;
  return newOrder;
}
