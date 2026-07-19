// 같은 타입 목록 내에서 dragged를 target '앞'으로 옮길 때의 새 order(중간값). 단일 PATCH.
// null = 이동 불가(자기 자신/이미 앞). 순수 함수 — 테스트 대상.
import { StudioNode } from "./useNodes";

export function computeOrder(list: StudioNode[], draggedId: string, targetId: string): number | null {
  if (draggedId === targetId) return null;
  const sorted = [...list].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const ti = sorted.findIndex((n) => n.node_id === targetId);
  if (ti < 0) return null;
  const prev = sorted[ti - 1];
  if (prev?.node_id === draggedId) return null;
  const targetOrder = sorted[ti].order ?? 0;
  const prevOrder = prev ? prev.order ?? 0 : targetOrder - 2;
  return (prevOrder + targetOrder) / 2;
}
