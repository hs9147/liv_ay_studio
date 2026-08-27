// 캐릭터 관계도 — 각 캐릭터의 최초(min order) 관계를 SVG 그래프로 시각화.
import { useTranslation } from "react-i18next";

import { StudioNode, nodeLabel, useNodes } from "./useNodes";

interface RelationVals {
  affection?: number;
  hostility?: number;
}
interface Var {
  order?: number;
  delta?: { relationships?: Record<string, RelationVals> };
}

function minRelations(node: StudioNode): Record<string, RelationVals> {
  const vars = (node.variables as Var[] | undefined) ?? [];
  if (vars.length === 0) return {};
  const min = vars.reduce((a, b) => ((a.order ?? Infinity) <= (b.order ?? Infinity) ? a : b));
  return min.delta?.relationships ?? {};
}

export function RelationshipGraph() {
  const { t } = useTranslation();
  const { data, isPending } = useNodes("character");

  if (isPending) return <p>{t("common.loading")}</p>;
  const chars = data ?? [];
  if (chars.length < 2) {
    return (
      <section className="panel">
        <h2>{t("graph.title")}</h2>
        <p>{t("graph.needCharacters")}</p>
      </section>
    );
  }

  const R = 150;
  const C = 200;
  const pos = new Map<string, { x: number; y: number }>();
  chars.forEach((c, i) => {
    const a = (2 * Math.PI * i) / chars.length - Math.PI / 2;
    pos.set(c.node_id, { x: C + R * Math.cos(a), y: C + R * Math.sin(a) });
  });

  const edges = chars.flatMap((c) =>
    Object.entries(minRelations(c))
      .filter(([targetId]) => pos.has(targetId))
      .map(([targetId, v]) => ({
        from: c.node_id,
        to: targetId,
        hostile: (v.hostility ?? 0) > (v.affection ?? 0),
      })),
  );

  return (
    <section className="relationship-graph">
      <h2>{t("graph.title")}</h2>
      <svg viewBox="0 0 400 400" role="img" aria-label={t("graph.title")}>
        {edges.map((e, i) => {
          const a = pos.get(e.from);
          const b = pos.get(e.to);
          if (!a || !b) return null;
          return (
            <line
              key={`${e.from}-${e.to}-${i}`}
              x1={a.x}
              y1={a.y}
              x2={b.x}
              y2={b.y}
              className={e.hostile ? "edge edge-hostile" : "edge edge-friendly"}
            />
          );
        })}
        {chars.map((c) => {
          const p = pos.get(c.node_id);
          if (!p) return null;
          return (
            <g key={c.node_id}>
              <circle cx={p.x} cy={p.y} r={8} className="graph-node" />
              <text x={p.x} y={p.y - 12} textAnchor="middle" className="graph-label">
                {nodeLabel(c) || c.node_id}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
