// 보드게임 프로젝트 데이터 훅 — studio-api /studio/boardgames (초안 저장소).
// 서버는 definition을 불투명하게 저장한다: 깨진 초안도 저장되는 것이 사양이고,
// 린트는 에디터(계약 Loader)가, 실행 검증은 런타임 Loader가 맡는다.
// 편집 충돌은 노드 그래프와 같은 프로토콜: base_updated_at 조건부 쓰기 → 409.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { api, apiBlob } from "../../shared/api/client";

export interface BoardgameSummary {
  game_id: string;
  owner_uid: string;
  name: string;
  created_at: string;
  updated_at: string;
  /** 발행된 최신 버전. 한 번도 발행하지 않았으면 없다. */
  published_version?: number;
  /** 기본은 비공개 — 발행해도 게임 섹션에 뜨지 않는다. 없으면 private. */
  visibility?: "private" | "public";
}

export interface Boardgame extends BoardgameSummary {
  definition: unknown;
}

const GAMES = "boardgames";
const gameKey = (id: string) => ["boardgame", id];

export function useBoardgames() {
  return useQuery({
    queryKey: [GAMES],
    queryFn: () => api<BoardgameSummary[]>("/api/v1/studio/boardgames"),
    retry: false,
  });
}

export function useBoardgame(gameId: string | null) {
  return useQuery({
    queryKey: gameKey(gameId ?? ""),
    queryFn: () => api<Boardgame>(`/api/v1/studio/boardgames/${gameId}`),
    enabled: gameId !== null,
    retry: false,
  });
}

export function useCreateBoardgame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; definition: unknown }) =>
      api<Boardgame>("/api/v1/studio/boardgames", { method: "POST", body: JSON.stringify(body) }),
    onSuccess: (game) => {
      qc.setQueryData(gameKey(game.game_id), game);
      void qc.invalidateQueries({ queryKey: [GAMES] });
    },
  });
}

/** 룰북 산문 → 정의 초안. **저장하지 않는다** — 서버가 만들어 준 것을 편집기에
 * 띄울 뿐이고, 저장은 작가가 기존 경로로 한다. 그래야 "모델이 만든 것"과 "작가가
 * 받아들인 것"이 갈린다.
 *
 * `faults`가 비어도 맞다는 뜻이 아니다. 스키마를 통과한 정의가 작가의 게임인지는
 * 사람만 안다 — 룰북 탭으로 원문과 대조하는 것이 수용 검사다. */
export interface ImportedDraft {
  definition: unknown;
  faults: { path: string; message: string }[];
  attempts: number;
  parse_error: string;
  /** 모델이 "이 어휘로는 못 옮긴다"고 말한 문장들. **비어 있는 것이 좋은 신호는
   * 아니다** — 못 옮긴 규칙을 조용히 빠뜨렸을 수도 있다. */
  unsupported: string[];
}

export interface ImportPrevious {
  definition: unknown;
  /** 사람이 읽는 문장. 플레이아웃 결함에는 가리킬 경로가 없다. */
  faults: string[];
}

export function useImportRulebook() {
  return useMutation({
    mutationFn: (body: { rulebook: string; locale: string; previous?: ImportPrevious }) =>
      api<ImportedDraft>("/api/v1/studio/boardgames/import", {
        method: "POST",
        body: JSON.stringify(body),
      }),
  });
}

export function useUpdateBoardgame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, ...body }: { gameId: string; base_updated_at: string; name?: string; definition?: unknown }) =>
      api<Boardgame>(`/api/v1/studio/boardgames/${gameId}`, { method: "PUT", body: JSON.stringify(body) }),
    onSuccess: (game) => {
      qc.setQueryData(gameKey(game.game_id), game);
      void qc.invalidateQueries({ queryKey: [GAMES] });
    },
  });
}

export function useDeleteBoardgame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gameId: string) => api<void>(`/api/v1/studio/boardgames/${gameId}`, { method: "DELETE" }),
    onSuccess: (_, gameId) => {
      qc.removeQueries({ queryKey: gameKey(gameId) });
      void qc.invalidateQueries({ queryKey: [GAMES] });
    },
  });
}

export interface BoardgamePackage {
  game_id: string;
  version: number;
  name: string;
  contract_version: string;
  published_at: string;
}

/** 발행 — 지금 저장된 정의를 불변 버전으로 굳힌다. 런타임이 받는 것은 이것뿐이다.
 *
 * 초안 저장과 달리 서버가 계약 스키마를 검사하고 위반 시 422로 거절한다. 여기 린트가
 * 이미 같은 스키마를 보고 있으므로 통상은 통과하지만, 통과 여부를 클라이언트 말만 믿고
 * 결정할 수는 없다 — 게이트는 서버에 있다. */
export function usePublishBoardgame() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (gameId: string) =>
      api<BoardgamePackage>(`/api/v1/studio/boardgames/${gameId}/publish`, { method: "POST" }),
    onSuccess: (_, gameId) => {
      qc.removeQueries({ queryKey: gameKey(gameId) });
      // 목록이 발행 버전을 보여주므로 같이 갱신한다.
      void qc.invalidateQueries({ queryKey: [GAMES] });
    },
  });
}

/** 공개 전환 — 발행과 별개다. 발행한 게임만 공개할 수 있다(409). */
export function useSetVisibility() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ gameId, visibility }: { gameId: string; visibility: "private" | "public" }) =>
      api<{ game_id: string; visibility: string }>(`/api/v1/studio/boardgames/${gameId}/visibility`, {
        method: "PUT",
        body: JSON.stringify({ visibility }),
      }),
    onSuccess: (_, { gameId }) => {
      qc.removeQueries({ queryKey: gameKey(gameId) });
      void qc.invalidateQueries({ queryKey: [GAMES] });
    },
  });
}

/** Print & Play PDF를 내려받는다 — 디지털과 실물이 같은 Definition에서 나온다(§5.4). */
export async function downloadPrintAndPlay(gameId: string, name: string, locale: string): Promise<void> {
  const blob = await apiBlob(`/api/v1/studio/boardgames/${gameId}/print?locale=${locale}`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name || gameId}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
