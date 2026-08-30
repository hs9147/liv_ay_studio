// 캐릭터 관계도 — 각 캐릭터의 최초(min order) 관계를 SVG 그래프로 시각화.
//
// 인물은 **작품별 집합으로** 앉는다. 노드가 작가 전체 범위라 한 원에 늘어놓으면 다른
// 작품 인물이 한자리에 섞이기 때문이다(배치 규칙은 graphLayout.ts). 집합을 가로지르는
// 관계선은 지우지 않는다 — 작품을 넘어 쓰는 인물이 있다는 것 자체가 정보다.
import { useTranslation } from "react-i18next";

import { CLUSTER_RADIUS, groupByWork, placeGroups } from "./graphLayout";
import { StudioNode, nodeLabel, useNodes } from "./useNodes";

/** 노드 반지름. 얼굴이 알아볼 만한 크기이자, 그림 없는 인물도 같은 크기로 선다 —
 *  크기가 섞이면 그림 유무가 인물의 비중처럼 읽힌다. */
const NODE_R = 16;

interface RelationVals {
  affection?: number;
  hostility?: number;
}
interface Var {
  order?: number;
  delta?: { relationships?: Record<string, RelationVals> };
}

/** 인물의 클로즈업 그림 주소. 없으면 빈 문자열 — 그 자리는 이름만 남는다.
 *
 *  인물은 에셋을 node_id로 가리킨다(`static.closeup_image`). 그림 주소는 그 에셋
 *  노드에 있으므로 전체 목록이 있어야 닿는다 — 작품 귀속과 같은 이유로 이미 받아 둔다. */
function closeupUrl(character: StudioNode, byId: Map<string, StudioNode>): string {
  const ref = (character.static as { closeup_image?: string } | undefined)?.closeup_image;
  const asset = ref ? byId.get(ref) : undefined;
  return typeof asset?.gcs_url === "string" ? asset.gcs_url : "";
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
  const byId = new Map((allNodes ?? []).map((n) => [n.node_id, n]));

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
          const face = closeupUrl(c, byId);
          const name = nodeLabel(c) || c.node_id;
          return (
            <g key={c.node_id}>
              {face ? (
                <>
                  {/* 얼굴은 동그랗게 자른다 — 네모난 그림이 관계선 위에 판처럼 얹히면
                      선을 따라가는 눈이 거기서 멈춘다. */}
                  <clipPath id={`face-${c.node_id}`}>
                    <circle cx={p.x} cy={p.y} r={NODE_R} />
                  </clipPath>
                  <image
                    href={face}
                    x={p.x - NODE_R}
                    y={p.y - NODE_R}
                    width={NODE_R * 2}
                    height={NODE_R * 2}
                    preserveAspectRatio="xMidYMid slice"
                    clipPath={`url(#face-${c.node_id})`}
                  />
                  <circle cx={p.x} cy={p.y} r={NODE_R} className="graph-portrait" />
                </>
              ) : (
                <circle cx={p.x} cy={p.y} r={NODE_R} className="graph-node" />
              )}
              {/* 이름은 그림이 있어도 남는다 — 얼굴만으로는 누구인지 말하지 못하고,
                  그림이 아직 안 올라온 인물과 나란히 읽혀야 한다. 자리는 아래다:
                  위에 두면 집합 이름과 겹친다. */}
              <text x={p.x} y={p.y + NODE_R + 12} textAnchor="middle" className="graph-label">
                {name}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
