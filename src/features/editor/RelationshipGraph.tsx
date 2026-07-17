// 캐릭터 관계 그래프 (A-5 시각화 ② — 읽기 뷰). story.initial_relations를 SVG 원형 배치.
// 편집 모드는 To-Do(F-계열) — 여기서는 시각화만. 라이브러리 없이 자족.
import { useTranslation } from "react-i18next";

import type { StudioNode } from "./useNodes";

interface Relation {
  char_a: string;
  char_b: string;
  affection?: number;
  hostility?: number;
  trust?: number;
  fear?: number;
}

// 관계의 우세 감정으로 선 색을 정한다 (호의=초록, 악의=빨강, 그 외=중립).
function edgeColor(r: Relation): string {
  const aff = r.affection ?? 0;
  const hos = r.hostility ?? 0;
  if (aff === 0 && hos === 0) return "#9ca3af";
  return aff >= hos ? "#16a34a" : "#dc2626";
}

export function RelationshipGraph({ story, characters }: {
  story: StudioNode;
  characters: StudioNode[];
}) {
  const { t } = useTranslation();
  const relations = (story.initial_relations as Relation[] | undefined) ?? [];
  const names = characters
    .map((c) => (c.static as { name?: string } | undefined)?.name)
    .filter((name): name is string => Boolean(name));

  if (names.length < 2) {
    return (
      <details className="panel">
        <summary>{t("graph.title")}</summary>
        <p>{t("graph.needCharacters")}</p>
      </details>
    );
  }

  const size = 320;
  const r = size / 2 - 50;
  const cx = size / 2;
  const cy = size / 2;
  const pos = new Map<string, { x: number; y: number }>();
  names.forEach((name, i) => {
    const angle = (2 * Math.PI * i) / names.length - Math.PI / 2;
    pos.set(name, { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) });
  });

  return (
    <details className="panel" open>
      <summary>{t("graph.title")}</summary>
      <svg viewBox={`0 0 ${size} ${size}`} className="relationship-graph" role="img"
        aria-label={t("graph.title")}>
        {relations.map((rel, i) => {
          const a = pos.get(rel.char_a);
          const b = pos.get(rel.char_b);
          if (!a || !b) return null;
          return (
            <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
              stroke={edgeColor(rel)} strokeWidth={2} opacity={0.7} />
          );
        })}
        {names.map((name) => {
          const p = pos.get(name)!;
          return (
            <g key={name}>
              <circle cx={p.x} cy={p.y} r={6} fill="currentColor" />
              <text x={p.x} y={p.y - 10} textAnchor="middle" fontSize={11} fill="currentColor">
                {name}
              </text>
            </g>
          );
        })}
      </svg>
    </details>
  );
}
