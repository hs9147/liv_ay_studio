import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api } from "../../shared/api/client";

export interface StudioNode {
  node_id: string;
  type: "world" | "character" | "story" | "scene" | "event" | "asset";
  parent_id: string | null;
  order: number;
  updated_at: string;
  [key: string]: unknown;
}

const nodesKey = (pid: string) => ["projects", pid, "nodes"];

export function useNodes(pid: string) {
  return useQuery({
    queryKey: nodesKey(pid),
    queryFn: () => api<StudioNode[]>(`/api/v1/studio/projects/${pid}/nodes`),
    retry: false,
  });
}

export function useCreateNode(pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { type: string; parent_id?: string | null; data?: Record<string, unknown> }) =>
      api<StudioNode>(`/api/v1/studio/projects/${pid}/nodes`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: nodesKey(pid) }),
  });
}

export function useDeleteNode(pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (nodeId: string) =>
      api(`/api/v1/studio/projects/${pid}/nodes/${nodeId}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: nodesKey(pid) }),
  });
}

// 자동 저장 (AD5): base_updated_at 조건부 쓰기 — 409 STUDIO_NODE_CONFLICT는 호출측에서 처리
export function useSaveNode(pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, baseUpdatedAt, data }: {
      nodeId: string;
      baseUpdatedAt: string;
      data: Record<string, unknown>;
    }) =>
      api<StudioNode>(`/api/v1/studio/projects/${pid}/nodes/${nodeId}`, {
        method: "PATCH",
        body: JSON.stringify({ base_updated_at: baseUpdatedAt, data }),
      }),
    onSuccess: (node) => {
      qc.setQueryData<StudioNode[]>(nodesKey(pid), (prev) =>
        prev?.map((n) => (n.node_id === node.node_id ? node : n)),
      );
    },
  });
}

// 순서 변경 (A-5 드래그앤드랍) — order만 조건부 PATCH. 낙관적 갱신으로 즉시 반영.
export function useReorderNode(pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ nodeId, baseUpdatedAt, order }: {
      nodeId: string;
      baseUpdatedAt: string;
      order: number;
    }) =>
      api<StudioNode>(`/api/v1/studio/projects/${pid}/nodes/${nodeId}`, {
        method: "PATCH",
        body: JSON.stringify({ base_updated_at: baseUpdatedAt, order }),
      }),
    onSuccess: (node) => {
      qc.setQueryData<StudioNode[]>(nodesKey(pid), (prev) =>
        prev?.map((n) => (n.node_id === node.node_id ? node : n)),
      );
    },
    onError: () => qc.invalidateQueries({ queryKey: nodesKey(pid) }),
  });
}

export function useExtract(pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ storyNodeId, context }: { storyNodeId: string; context: string }) =>
      api(`/api/v1/studio/projects/${pid}/stories/${storyNodeId}/extract`, {
        method: "POST",
        body: JSON.stringify({ context }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: nodesKey(pid) }),
  });
}

export function useGenerateAsset(pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { kind: string; prompt: string; style?: string }) =>
      api<StudioNode & { gem_balance: number }>(
        `/api/v1/studio/projects/${pid}/assets/generate`,
        { method: "POST", body: JSON.stringify(body) },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: nodesKey(pid) }),
  });
}

export function usePublishVn(pid: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (storyNodeId: string) =>
      api<{ content_id: string; publish_no: number; source_version_no: number }>(
        `/api/v1/studio/projects/${pid}/stories/${storyNodeId}/publish/vn`,
        { method: "POST" },
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["projects", pid, "nodes"] }),
  });
}
