// 멀티플레이 설정 — 1인이면 접히고, 고른 값이 발행 매핑이 읽는 자리에 저장된다.
//
// 저장 모양이 중요한 이유는 오디오와 같다: 서버가 `publish_settings.multiplayer`에서
// 그 이름 그대로 읽어 발행 요청에 싣는다. 어긋나면 4인용으로 만든 작품이 1인용으로
// 조용히 발행된다.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { NodeEditor } from "./NodeEditor";

const WORK = {
  node_id: "nd_w",
  type: "work",
  owner_uid: "u",
  version: 2,
  order: 0,
  updated_at: "2026-08-18T00:00:00Z",
  title: "달빛 아래",
  refs: [],
};

function server(work: Record<string, unknown> = WORK) {
  const calls: { path: string; method: string; body?: unknown }[] = [];
  vi.mocked(api).mockImplementation((path: string, init?: RequestInit) => {
    calls.push({
      path,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    if (path.startsWith("/api/v1/audio/catalog")) return Promise.resolve({ items: [] });
    if (path.endsWith("/versions")) return Promise.resolve([]);
    if (path.endsWith("/ref-updates")) return Promise.resolve([]);
    if (path.includes("type=")) return Promise.resolve([]);
    return Promise.resolve(work);
  });
  return calls;
}

function renderEditor() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/nodes/nd_w"]}>
        <Routes>
          <Route path="/nodes/:nodeId" element={<NodeEditor />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const withPlayers = (n: number) => ({
  ...WORK,
  publish_settings: { multiplayer: { max_players: n } },
});

describe("멀티플레이 설정", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("1인이면 인원만 묻는다", async () => {
    // 혼자 하는 작품에 파티 크기·턴 제한을 물어볼 이유가 없다.
    server();
    renderEditor();

    await waitFor(() => expect(screen.getByText(i18n.t("multiplayer.title"))).toBeInTheDocument());
    expect(screen.getByText(i18n.t("multiplayer.solo"))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("multiplayer.field.max_players"))).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("multiplayer.field.party_size_limit"))).not.toBeInTheDocument();
    expect(screen.queryByText(i18n.t("multiplayer.field.game_mode"))).not.toBeInTheDocument();
  });

  it("2인 이상이면 나머지 설정이 나온다", async () => {
    server(withPlayers(4));
    renderEditor();

    await waitFor(() =>
      expect(screen.getByText(i18n.t("multiplayer.field.game_mode"))).toBeInTheDocument(),
    );
    for (const key of ["conflict_resolution", "turn_time_limit", "timeout_change",
                       "allow_late_join", "party_size_limit", "allow_party_change",
                       "individual_activity_allowed", "temp_solo_allowed",
                       "character_selection", "character_selection_public", "game_rules"]) {
      expect(screen.getByText(i18n.t(`multiplayer.field.${key}`))).toBeInTheDocument();
    }
    expect(screen.queryByText(i18n.t("multiplayer.solo"))).not.toBeInTheDocument();
  });

  it("고른 값이 발행 매핑이 읽는 자리에 저장된다", async () => {
    const calls = server(withPlayers(4));
    renderEditor();

    await waitFor(() =>
      expect(screen.getByText(i18n.t("multiplayer.field.game_mode"))).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByDisplayValue(i18n.t("multiplayer.option.game_mode.sync")), {
      target: { value: "async" },
    });

    await waitFor(() => {
      const patch = calls.find((c) => c.method === "PATCH");
      expect(patch?.body).toEqual({
        base_updated_at: WORK.updated_at,
        // 서버는 publish_settings를 통째로 덮는다 — 기존 값을 들고 간다.
        data: { publish_settings: { multiplayer: { max_players: 4, game_mode: "async" } } },
        order: undefined,
      });
    });
  });

  it("숫자는 타이핑마다 보내지 않는다", async () => {
    // 조건부 쓰기(base_updated_at)라 연달아 보내면 뒤엣것이 409로 떨어진다.
    const calls = server(withPlayers(4));
    renderEditor();

    await waitFor(() =>
      expect(screen.getByText(i18n.t("multiplayer.field.party_size_limit"))).toBeInTheDocument(),
    );
    const input = screen.getByLabelText(i18n.t("multiplayer.field.party_size_limit"));
    fireEvent.change(input, { target: { value: "3" } });

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.filter((c) => c.method === "PATCH")).toEqual([]);

    fireEvent.blur(input);
    await waitFor(() => {
      const patch = calls.find((c) => c.method === "PATCH");
      expect(patch?.body).toMatchObject({
        data: { publish_settings: { multiplayer: { party_size_limit: 3 } } },
      });
    });
  });

  it("work가 아닌 노드에는 뜨지 않는다", async () => {
    server({ ...WORK, node_id: "nd_c", type: "character", static: { name: "리나" } });
    renderEditor();

    await waitFor(() => expect(screen.getByDisplayValue("리나")).toBeInTheDocument());
    expect(screen.queryByText(i18n.t("multiplayer.title"))).not.toBeInTheDocument();
  });
});
