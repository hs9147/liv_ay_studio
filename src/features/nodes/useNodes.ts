// 노드 그래프 데이터 훅 — top-level studio_nodes (스키마 v3.0). 쓰기는 전부 studio-api REST.
// 노드는 프로젝트에 종속되지 않고 owner 스코프 전역. Work가 큐레이션 단위.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../shared/api/client";

export type NodeType = "character" | "event" | "scene" | "world" | "asset" | "work";

export interface StudioNode {
  node_id: string;
  type: NodeType;
  owner_uid: string;
  version: number;
  order: number;
  updated_at: string;
  [key: string]: unknown;
}

const NODES = "nodes";
const nodeKey = (id: string) => ["node", id];

// 노드 봉투(envelope) 필드 — 편집 대상 content에서 제외.
export const ENVELOPE = new Set([
  "node_id", "type", "owner_uid", "version", "order", "updated_at",
  "created_at", "license", "origin", "primary_locale",
]);

export function nodeContent(node: StudioNode): Record<string, unknown> {
  return Object.fromEntries(Object.entries(node).filter(([k]) => !ENVELOPE.has(k)));
}

// 목록 표시 라벨 (타입별 대표 필드). 없으면 빈 문자열 → 호출측에서 폴백.
export function nodeLabel(node: StudioNode): string {
  const s = (node.static as { name?: string } | undefined)?.name;
  const pick = (v: unknown) => (typeof v === "string" ? v : "");
  switch (node.type) {
    case "character": return pick(s);
    case "work":
    case "world": return pick(node.title) || pick(node.name);
    case "event": return pick(node.name);
    case "scene": return pick(node.title);
    case "asset": return pick(node.kind);
    default: return "";
  }
}

const byOrder = (a: StudioNode, b: StudioNode) => (a.order ?? 0) - (b.order ?? 0);

/**
 * 작품 → 에피소드.
 *
 * 에피소드도 **work 노드다.** 새 타입을 만들지 않은 까닭은 발행이 전부 work 기준으로
 * 돌기 때문이다 — 회차를 내는 것이 곧 work를 내는 것이라, 에피소드를 다른 종류로
 * 만들면 발행·번역·굿즈·평가가 전부 두 벌이 된다.
 *
 * 그래서 구분은 «관계»로 한다: **어느 work의 refs에도 들어 있지 않으면 작품이고,
 * 들어 있으면 그 작품의 에피소드다.** 필드를 더하지 않으므로 이미 있는 작품들은
 * 그대로 작품이고, 아래에 회차를 만드는 순간 시리즈가 된다.
 */
export function episodesOf(work: StudioNode, all: StudioNode[]): StudioNode[] {
  const byId = new Map(all.map((n) => [n.node_id, n]));
  return refIds(work)
    .map((id) => byId.get(id))
    .filter((n): n is StudioNode => n?.type === "work")
    .sort(byOrder);
}

/** 이 회차를 데리고 있는 작품. 없으면 null — 그 자신이 작품이다. */
export function seriesOf(node: StudioNode, all: StudioNode[]): StudioNode | null {
  return workPlaces(all).get(node.node_id)?.series ?? null;
}

/**
 * work의 **역할**.
 *
 * 회차를 work로 표현한 대가로 한 타입이 두 일을 한다 — 담는 쪽(작품)과 내는 쪽(회차).
 * 그 구분을 각 화면이 그때그때 다시 판단하면 갈린다. 여기서 한 번에 매긴다.
 *
 * - `series`  회차를 데리고 있는 작품. **발행 단위가 아니다** — 담는 그릇이다
 * - `episode` 어느 작품의 회차. 발행 단위
 * - `solo`    회차가 없는 작품. 그 자신이 발행 단위다(계층을 쓰기 전의 모든 작품)
 */
export type WorkRole = "series" | "episode" | "solo";

export interface WorkPlace {
  role: WorkRole;
  /** 이 회차를 데리고 있는 작품. `episode`일 때만 있다. */
  series: StudioNode | null;
}

export function workPlaces(all: StudioNode[] | undefined): Map<string, WorkPlace> {
  const works = (all ?? []).filter((n) => n.type === "work");
  const parent = new Map<string, StudioNode>();
  for (const work of works) {
    for (const id of refIds(work)) {
      // 자기를 가리키는 참조는 부모가 아니다.
      if (id !== work.node_id && works.some((w) => w.node_id === id)) parent.set(id, work);
    }
  }
  const places = new Map<string, WorkPlace>();
  for (const work of works) {
    const series = parent.get(work.node_id) ?? null;
    const hasEpisodes = refIds(work).some((id) => parent.get(id)?.node_id === work.node_id);
    places.set(work.node_id, {
      role: series ? "episode" : hasEpisodes ? "series" : "solo",
      series,
    });
  }
  return places;
}

/** 작업 공간 목록 — 담는 쪽만. 회차는 자기 작품 안에서 보인다. */
export function seriesList(all: StudioNode[] | undefined): StudioNode[] {
  const places = workPlaces(all);
  return (all ?? [])
    .filter((n) => n.type === "work" && places.get(n.node_id)?.role !== "episode")
    .sort(byOrder);
}

/**
 * **낼 수 있는 것들** — 회차와 홀로 선 작품.
 *
 * 매체 목록(웹툰·쇼츠·전자책·굿즈)이 세는 것이 이것이다. 담는 그릇(series)은 씬도
 * 컷도 없으므로 목록에 서면 「컷 0개」짜리 빈 줄이 된다.
 *
 * 순서는 작품 → 그 안의 회차다. 회차가 작품별로 모여야 「1화」가 둘일 때 구분된다.
 */
export function publishableWorks(all: StudioNode[] | undefined): StudioNode[] {
  const places = workPlaces(all);
  const works = (all ?? []).filter(
    (n) => n.type === "work" && places.get(n.node_id)?.role !== "series",
  );
  return works.sort((a, b) => {
    const sa = places.get(a.node_id)?.series;
    const sb = places.get(b.node_id)?.series;
    const ka = sa?.order ?? a.order ?? 0;
    const kb = sb?.order ?? b.order ?? 0;
    if (ka !== kb) return ka - kb;
    return (a.order ?? 0) - (b.order ?? 0);
  });
}

/** 목록에 적을 이름 — 회차면 「작품 · 회차」다. 「1화」만 적으면 어느 작품인지 모른다. */
export function workLabel(
  work: StudioNode, places: Map<string, WorkPlace>, untitled: string,
): string {
  const series = places.get(work.node_id)?.series;
  const own = nodeLabel(work) || untitled;
  return series ? `${nodeLabel(series) || untitled} · ${own}` : own;
}

export interface SceneGroup {
  /** 이 집합의 사건. 사건에 묶이지 않은 씬은 null 집합에 모인다. */
  event: StudioNode | null;
  scenes: StudioNode[];
}

/** 작품 → 사건 → 씬.
 *
 *  그림도 영상도 **씬에서** 만들어진다. 만들러 가는 길이 이 셋이고, 길을 두 화면이
 *  각자 깔면 웹툰에서 보이는 씬과 쇼츠에서 보이는 씬이 달라진다.
 *
 *  작품이 refs로 사건을 가리키고(스키마 §2.6), 사건이 scene_refs로 씬을 가리킨다(§2.3).
 *  씬은 작품이 곧장 가리킬 수도 있다 — 그런 씬은 맨 뒤 「사건 없음」 집합에 모인다.
 *  두 사건이 같은 씬을 가리키면 **첫 사건에만** 둔다: 같은 씬이 두 번 서면 어느 쪽에서
 *  고쳐야 하는지 화면이 답하지 못한다.
 *
 *  씬이 없는 사건도 집합으로 남긴다 — 비었다는 것도 작가가 받아야 할 답이다. */
export function sceneGroups(work: StudioNode, all: StudioNode[]): SceneGroup[] {
  const byId = new Map(all.map((n) => [n.node_id, n]));
  const children = refIds(work).map((id) => byId.get(id));
  const taken = new Set<string>();

  // 관계가 **양쪽에 적힐 수 있다.** 사건이 씬 목록을 들거나(`event.scene_refs`),
  // 씬이 자기 사건을 가리키거나(`scene.event_ref`). 실측에서는 뒤쪽이 정본이었다 —
  // 이관해 온 작품 123개 씬 전부가 `event_ref`를 갖고 있었고, 사건 47개 중
  // `scene_refs`를 가진 것은 하나도 없었다. 앱 콘텐츠의 사건이 씬 목록을 안 들기
  // 때문이다. 한 방향만 읽으면 그 작품에서는 화면이 통째로 빈다.
  const byEvent = new Map<string, StudioNode[]>();
  for (const node of children) {
    if (node?.type !== "scene") continue;
    const eventId = typeof node.event_ref === "string" ? node.event_ref : "";
    if (!eventId) continue;
    byEvent.set(eventId, [...(byEvent.get(eventId) ?? []), node]);
  }

  const groups = children
    .filter((n): n is StudioNode => n?.type === "event")
    .sort(byOrder)
    .map((event) => {
      // 사건이 순서를 적어 뒀으면 그 순서를 쓴다 — 작가가 정한 것이다.
      const listed = idsIn(event.scene_refs)
        .map((id) => byId.get(id))
        .filter((n): n is StudioNode => n?.type === "scene");
      const pointed = (byEvent.get(event.node_id) ?? []).sort(byOrder);
      const scenes: StudioNode[] = [];
      for (const scene of [...listed, ...pointed]) {
        if (taken.has(scene.node_id)) continue;   // 두 사건이 같은 씬을 가리키면 첫 사건에만
        taken.add(scene.node_id);
        scenes.push(scene);
      }
      return { event, scenes };
    });

  const loose = children
    .filter((n): n is StudioNode => n?.type === "scene" && !taken.has(n.node_id))
    .sort(byOrder);
  return loose.length > 0 ? [...groups, { event: null, scenes: loose }] : groups;
}

/** 이 Work의 씬 — 순서대로, 사건이 데려온 것까지.
 *
 *  책의 챕터도 웹툰의 컷도 여기서 나온다. 두 화면이 각자 참조를 훑으면 "이 작품의 씬"이
 *  두 벌 생기고, 둘이 어긋나는 것은 조용히 일어난다.
 *  (본문은 여기 없다 — 목록 응답에 씬 본문은 실리지 않는다. 본문이 필요한 쪽은
 *  노드를 하나씩 읽는다.) */
export function workScenes(work: StudioNode, all: StudioNode[]): StudioNode[] {
  // 이어 붙이는 순서는 사건 순이 아니라 씬 순(order)이다 — 책의 챕터 순서가 그렇게
  // 정해져 있었고, 사건을 도입했다고 이미 낸 책의 차례가 바뀌면 안 된다.
  return sceneGroups(work, all).flatMap((g) => g.scenes).sort(byOrder);
}

/** 참조 목록 → node_id. `[{node_id}]` 꼴이지만 문자열로 저장된 것도 받는다. */
export function idsIn(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((r) => (typeof r === "string" ? r : (r as { node_id?: string })?.node_id))
    .filter((id): id is string => typeof id === "string");
}

/** work 노드의 refs → 자식 node_id. */
export function refIds(node: StudioNode): string[] {
  return idsIn(node.refs);
}

/** 노드 → 그를 가리키는 작품들(order 순). 작품 자신도 자기 이름으로 묶인다.
 *
 *  자식은 작품을 가리키지 않는다 — 작품이 refs로 자식을 가리킨다. 그래서 귀속은
 *  **전체 목록에서만** 나오고, 한 노드가 여러 작품에 걸칠 수 있다. 하나만 골라야 하는
 *  쪽은 `[0]`을 본다 — 목록과 관계도가 같은 첫 작품을 말해야 하므로 고르는 규칙도
 *  여기 한 곳에 둔다. */
export function worksOf(all: StudioNode[] | undefined): Map<string, StudioNode[]> {
  const map = new Map<string, StudioNode[]>();
  const push = (id: string, work: StudioNode) => map.set(id, [...(map.get(id) ?? []), work]);

  const works = (all ?? [])
    .filter((n) => n.type === "work")
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  for (const work of works) {
    for (const id of refIds(work)) push(id, work);
  }
  // 어디에도 안 묶인 work만 자기 이름으로 선다. **회차는 부모가 대신한다** —
  // 자기 자신도 함께 매핑하면 목록 표가 회차 행에 자기 이름을 쓸지 부모 이름을
  // 쓸지가 정렬 순서에 달리게 된다(조용히 갈린다).
  for (const work of works) if (!map.has(work.node_id)) push(work.node_id, work);
  return map;
}

export function useNodes(type?: NodeType) {
  return useQuery({
    queryKey: type ? [NODES, type] : [NODES],
    queryFn: () => api<StudioNode[]>(`/api/v1/studio/nodes${type ? `?type=${type}` : ""}`),
    retry: false,
  });
}

export function useNode(nodeId: string) {
  return useQuery({
    queryKey: nodeKey(nodeId),
    queryFn: () => api<StudioNode>(`/api/v1/studio/nodes/${nodeId}`),
    retry: false,
  });
}

function invalidateNodes(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: [NODES] });
}

export function useCreateNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { type: NodeType; order?: number; data?: Record<string, unknown> }) =>
      api<StudioNode>("/api/v1/studio/nodes", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: () => invalidateNodes(qc),
  });
}

/** 작품에 회차 하나 — **서버가 세우고 잇는다.**
 *
 *  전에는 클라이언트가 둘로 나눠 했고, 사이에서 끊기면 어느 작품도 가리키지 않는
 *  노드가 남았다. 원자성은 서버에서만 온다. */
export function useAddEpisode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ workId, title }: { workId: string; title?: string }) =>
      api<StudioNode>(`/api/v1/studio/nodes/${workId}/episodes`, {
        method: "POST",
        body: JSON.stringify({ title }),
      }),
    onSuccess: () => invalidateNodes(qc),
  });
}

export function useDeleteNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) =>
      api(`/api/v1/studio/nodes/${nodeId}`, { method: "DELETE" }),
    onSuccess: () => invalidateNodes(qc),
  });
}

export function useForkNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, baseUpdatedAt, versionNo }: {
      nodeId: string; baseUpdatedAt: string; versionNo?: number;
    }) => api<StudioNode>(`/api/v1/studio/nodes/${nodeId}/fork`, {
      method: "POST", body: JSON.stringify({ base_updated_at: baseUpdatedAt, version_no: versionNo }),
    }),
    onSuccess: (node) => {
      qc.setQueryData(nodeKey(node.node_id), node);
      invalidateNodes(qc);
    },
  });
}

// 자동 저장 (AD5): base_updated_at 조건부 쓰기 — 409 STUDIO_NODE_CONFLICT는 호출측 처리.
export function useSaveNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, baseUpdatedAt, data, order }: {
      nodeId: string;
      baseUpdatedAt: string;
      data?: Record<string, unknown>;
      order?: number;
    }) =>
      api<StudioNode>(`/api/v1/studio/nodes/${nodeId}`, {
        method: "PATCH",
        body: JSON.stringify({ base_updated_at: baseUpdatedAt, data, order }),
      }),
    onSuccess: (node) => {
      qc.setQueryData(nodeKey(node.node_id), node);
      invalidateNodes(qc);
    },
  });
}

// BGM 카탈로그 — 플랫폼 기본 + 작가가 구매한 것 + 작가가 앱에서 생성한 것.
// app-api와 **같은 라우터**를 studio-api가 마운트한 것이라 경로가 같다(결정 32).
export interface AudioCatalogItem {
  item_id: string;
  catalog_item_id?: string;
  name: string;
  url: string;
  owned: boolean;
}

export function useAudioCatalog() {
  return useQuery({
    queryKey: ["audio-catalog"],
    queryFn: async () =>
      (await api<{ items: AudioCatalogItem[] }>("/api/v1/audio/catalog?category=bgm")).items,
    retry: false,
  });
}

export function useExtract() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      context: string; work_kind?: string;
      /** 채울 회차. 주면 새 작품을 만들지 않고 그 회차에 이어 붙인다. */
      into_work_id?: string;
    }) =>
      api<{ work_node_id: string; created: Record<string, number>; warnings: string[] }>(
        "/api/v1/studio/nodes/extract",
        { method: "POST", body: JSON.stringify(body) },
      ),
    onSuccess: () => invalidateNodes(qc),
  });
}

// 발행 다음 관문 — 평가·등록 (결정 3). 점수 기준은 서버에만 있다.
export interface EvalResult {
  total?: number;
  originality?: number;
  immersion?: number;
  character_appeal?: number;
  interactivity?: number;
  message?: string;
  reason?: string;
  cooldown?: boolean;
  next_evaluation_at?: string;
}

export function useEvaluatePublished() {
  return useMutation({
    mutationFn: (workNodeId: string) =>
      api<EvalResult>(`/api/v1/studio/nodes/${workNodeId}/publish/evaluate`, { method: "POST" }),
  });
}

export function useRegisterPublished() {
  return useMutation({
    mutationFn: (workNodeId: string) =>
      api<{ status: string; message?: string }>(
        `/api/v1/studio/nodes/${workNodeId}/publish/register`, { method: "POST" }),
  });
}

// 발행 전 diff — 다음 발행이 무엇을 바꾸는가 (발행물과의 차이).
export interface PublishChange {
  field: string;
  from?: unknown;
  to?: unknown;
  added?: string[];
  removed?: string[];
  before?: number;
  after?: number;
  changed?: number | boolean;
}

export function usePublishDiff(workNodeId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["publish-diff", workNodeId],
    queryFn: () => api<{ first_publish: boolean; changes: PublishChange[] }>(
      `/api/v1/studio/nodes/${workNodeId}/publish/diff`),
    enabled,
    retry: false,
  });
}

// 해제 — A-4 마커를 내리고 Studio 연결을 끊는다 (결정 5). 만료 구독자도 부를 수 있다.
export function useReleasePublication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workNodeId: string) =>
      api<{ released: string[] }>(`/api/v1/studio/nodes/${workNodeId}/publish/release`,
        { method: "POST" }),
    onSuccess: (_res, workNodeId) => qc.invalidateQueries({ queryKey: nodeKey(workNodeId) }),
  });
}

// 이관 — 앱에서 만든 작품을 노드 그래프로 되돌린다 (결정 5).
export interface ImportCandidate {
  content_id: string;
  title: string;
  is_adult: boolean;
  managed_by_studio: boolean;
}

export function useImportCandidates() {
  return useQuery({
    queryKey: ["import-candidates"],
    queryFn: () => api<ImportCandidate[]>("/api/v1/studio/nodes/import/candidates"),
    retry: false,
  });
}

export function useImportContent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (contentId: string) =>
      api<{ work_node_id: string; created: Record<string, number> }>(
        `/api/v1/studio/nodes/import/${contentId}`, { method: "POST" }),
    onSuccess: () => {
      invalidateNodes(qc);
      qc.invalidateQueries({ queryKey: ["import-candidates"] });
    },
  });
}

export function useGenerateAsset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      kind: string; prompt: string; style?: string;
      /** 이 그림에 서는 인물 노드들 — 같은 얼굴이 이어지게(서버가 그림 주소를 뽑는다). */
      ref_node_ids?: string[];
    }) =>
      api<StudioNode & { gem_balance: number }>("/api/v1/studio/nodes/assets/generate", {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => invalidateNodes(qc),
  });
}

export function usePublishVn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workNodeId: string) =>
      api<{ content_id: string; publish_no: number; source_version_no: number }>(
        `/api/v1/studio/nodes/${workNodeId}/publish/vn`,
        { method: "POST" },
      ),
    onSuccess: (_res, workNodeId) => qc.invalidateQueries({ queryKey: nodeKey(workNodeId) }),
  });
}

// universe로 보내기 (총괄 확정 2026-08 — studio 산출물 → universe). VN 발행과 다르다:
// 평가 관문이 없고(발행이 곧 등록), 공개 전환은 여기 없다 — universe에서 작가가 한다.
export function usePublishEbook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workNodeId: string) =>
      api<{ content_id: string; publish_no: number; source_version_no: number }>(
        `/api/v1/studio/nodes/${workNodeId}/publish/ebook`,
        { method: "POST" },
      ),
    onSuccess: (_res, workNodeId) => qc.invalidateQueries({ queryKey: nodeKey(workNodeId) }),
  });
}

export function useTranslate() {
  return useMutation({
    mutationFn: ({ workNodeId, targets }: { workNodeId: string; targets: string[] }) =>
      api<{ translated: Record<string, number> }>(
        `/api/v1/studio/nodes/${workNodeId}/translate`,
        { method: "POST", body: JSON.stringify({ targets }) },
      ),
  });
}

export interface RefUpdate {
  node_id: string;
  pinned_version: number | null;
  latest_version: number;
}

export interface RefUpdateDiff {
  node_id: string;
  from: number | null;
  to: number;
  diff: {
    added: Record<string, unknown>;
    removed: Record<string, unknown>;
    changed: Record<string, { from: unknown; to: unknown }>;
  };
}

export function useRefUpdateDiff(workNodeId: string, refNodeId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["ref-update-diff", workNodeId, refNodeId],
    queryFn: () => api<RefUpdateDiff>(
      `/api/v1/studio/nodes/${workNodeId}/ref-updates/${refNodeId}/diff`),
    enabled,
    retry: false,
  });
}

export function useRefUpdates(workNodeId: string) {
  return useQuery({
    queryKey: ["ref-updates", workNodeId],
    queryFn: () => api<RefUpdate[]>(`/api/v1/studio/nodes/${workNodeId}/ref-updates`),
    retry: false,
  });
}

export function useApplyRefUpdate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ workNodeId, refNodeId }: { workNodeId: string; refNodeId: string }) =>
      api(`/api/v1/studio/nodes/${workNodeId}/ref-updates/${refNodeId}/apply`, { method: "POST" }),
    onSuccess: (_res, { workNodeId }) => {
      qc.invalidateQueries({ queryKey: ["ref-updates", workNodeId] });
      qc.invalidateQueries({ queryKey: ["ref-update-diff", workNodeId] });
      qc.invalidateQueries({ queryKey: nodeKey(workNodeId) });
    },
  });
}

export interface NodeVersion {
  version_no: number;
  event: string | null;
  created_at: string;
}

export function useVersions(nodeId: string) {
  return useQuery({
    queryKey: ["versions", nodeId],
    queryFn: () => api<NodeVersion[]>(`/api/v1/studio/nodes/${nodeId}/versions`),
    retry: false,
  });
}

/** 복원 — 서버가 **되돌리기 직전 상태를 먼저 한 판 얼린다.** 그래서 목록이 늘고,
 *  노드 본문도 바뀌므로 둘 다 무효화한다. */
export function useRestoreVersion() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, versionNo }: { nodeId: string; versionNo: number }) =>
      api<StudioNode>(`/api/v1/studio/nodes/${nodeId}/versions/${versionNo}/restore`, {
        method: "POST",
      }),
    onSuccess: (_res, { nodeId }) => {
      qc.invalidateQueries({ queryKey: ["versions", nodeId] });
      qc.invalidateQueries({ queryKey: nodeKey(nodeId) });
    },
  });
}

// 발행물 현황 — 낸 것이 지금 어떤 상태인가 (저작권 보류·앱 삭제·반응 수치).
// 기준은 Work 노드의 발행 이력이다. 앱의 창작 허브 목록과 다른 질문이라 서버도
// 다른 자리에서 답한다(결정 32).
export interface Publication {
  work_node_id: string;
  work_title: string;
  content_id: string;
  publish_no: number | null;
  missing: boolean;
  is_deleted: boolean;
  title: string;
  is_registered: boolean;
  is_published: boolean;
  is_adult: boolean;
  copyright_hold: boolean;
  copyright_note: string;
  avg_rating: number;
  rating_count: number;
  play_count: number;
}

export function usePublications() {
  return useQuery({
    queryKey: ["publications"],
    queryFn: () => api<Publication[]>("/api/v1/studio/nodes/publications"),
    retry: false,
  });
}
