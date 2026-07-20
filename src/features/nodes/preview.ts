// VN 프리뷰용 클라이언트 상태 파생 — 특정 씬 시점(order)의 캐릭터 상태(E9).
// baseline(원형)은 별도로 보고, 여기선 order 이하 변수 델타 누적분만 계산.
import { StudioNode } from "./useNodes";

interface Var {
  order?: number;
  delta?: Record<string, unknown>;
}

function deepMerge(base: Record<string, unknown>, overlay: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(overlay)) {
    const b = base[k];
    if (v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" && !Array.isArray(b)) {
      deepMerge(b as Record<string, unknown>, v as Record<string, unknown>);
    } else {
      base[k] = v;
    }
  }
}

export function deriveStateAt(character: StudioNode, uptoOrder: number): Record<string, unknown> {
  const vars = ((character.variables as Var[] | undefined) ?? [])
    .filter((v) => (v.order ?? 0) <= uptoOrder)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const state: Record<string, unknown> = {};
  for (const v of vars) deepMerge(state, v.delta ?? {});
  return state;
}
