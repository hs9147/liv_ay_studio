// 캐릭터 관계도 — 각 캐릭터의 최초(min order) 관계를 SVG 그래프로 시각화.
//
// 인물은 **작품별 집합으로** 앉는다. 노드가 작가 전체 범위라 한 원에 늘어놓으면 다른
// 작품 인물이 한자리에 섞이기 때문이다(배치 규칙은 graphLayout.ts). 집합을 가로지르는
// 관계선은 지우지 않는다 — 작품을 넘어 쓰는 인물이 있다는 것 자체가 정보다.
import { useTranslation } from "react-i18next";

import { CLUSTER_RADIUS, groupByWork, placeGroups } from "./graphLayout";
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
  // 귀속은 전체 목록에서만 나온다 — 거른 조회에는 work 노드가 없다.
  const { data: allNodes } = useNodes();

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

  const { clusters, positions: pos, width, height } = placeGroups(
    groupByWork(chars, allNodes ?? []),
  );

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
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t("graph.title")}>
        {/* 집합이 먼저다 — 테두리와 이름은 인물 뒤에 깔린다. */}
        {clusters.map((cluster, i) => (
          <g key={cluster.work?.node_id ?? `loose-${i}`} className="graph-cluster">
            <circle cx={cluster.cx} cy={cluster.cy} r={CLUSTER_RADIUS} />
            <text x={cluster.cx} y={cluster.cy - CLUSTER_RADIUS - 8} textAnchor="middle">
              {cluster.work
                ? nodeLabel(cluster.work) || t("nodes.untitled")
                : t("graph.noWork")}
            </text>
          </g>
        ))}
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
