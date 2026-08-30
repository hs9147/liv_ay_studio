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

/** 이 Work가 참조하는 씬 노드 — 씬만, 순서대로.
 *
 *  책의 챕터도 웹툰의 컷도 여기서 나온다. 두 화면이 각자 참조를 훑으면 "이 작품의 씬"이
 *  두 벌 생기고, 둘이 어긋나는 것은 조용히 일어난다.
 *  (본문은 여기 없다 — 목록 응답에 씬 본문은 실리지 않는다. 본문이 필요한 쪽은
 *  노드를 하나씩 읽는다.) */
export function workScenes(work: StudioNode, all: StudioNode[]): StudioNode[] {
  const refs = (work.refs as { node_id: string }[] | undefined) ?? [];
  const byId = new Map(all.map((n) => [n.node_id, n]));
  return refs
    .map((r) => byId.get(r.node_id))
    .filter((n): n is StudioNode => n?.type === "scene")
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/** work 노드의 refs → 자식 node_id. `[{node_id}]` 꼴이지만 문자열로 저장된 것도 받는다. */
export function refIds(node: StudioNode): string[] {
  const refs = node.refs;
  if (!Array.isArray(refs)) return [];
  return refs
    .map((r) => (typeof r === "string" ? r : (r as { node_id?: string })?.node_id))
    .filter((id): id is string => typeof id === "string");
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
    push(work.node_id, work);
    for (const id of refIds(work)) push(id, work);
  }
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

export function useDeleteNode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) =>
      api(`/api/v1/studio/nodes/${nodeId}`, { method: "DELETE" }),
    onSuccess: () => invalidateNodes(qc),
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
    mutationFn: (body: { context: string; work_kind?: string }) =>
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
    mutationFn: (body: { kind: string; prompt: string; style?: string }) =>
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
