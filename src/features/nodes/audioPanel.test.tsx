// 메인 테마 BGM 고르기 — 무엇을 고를 수 있고, 고른 것이 어떤 모양으로 저장되는가.
//
// 저장 모양이 중요한 이유: 서버의 발행 매핑이 `publish_settings.audio.theme_bgm`을
// 정확히 그 자리에서 읽는다. 여기서 한 칸이라도 어긋나면 발행된 작품이 조용히
// 무음으로 나가고, 화면에는 아무 오류도 뜨지 않는다.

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

const CATALOG = [
  { item_id: "bgm_owned", name: "달빛 왈츠", url: "https://cdn/owned.mp3", owned: true },
  { item_id: "bgm_locked", name: "폭풍 서곡", url: "https://cdn/locked.mp3", owned: false },
];

const CAST = [
  { node_id: "nd_c1", type: "character", owner_uid: "u", version: 1, order: 0,
    updated_at: "2026-08-18T00:00:00Z", static: { name: "리나" } },
  { node_id: "nd_c2", type: "character", owner_uid: "u", version: 1, order: 1,
    updated_at: "2026-08-18T00:00:00Z", static: { name: "세라" } },
];

function server(work: Record<string, unknown> = WORK) {
  const calls: { path: string; method: string; body?: unknown }[] = [];
  vi.mocked(api).mockImplementation((path: string, init?: RequestInit) => {
    calls.push({
      path,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    if (path.startsWith("/api/v1/audio/catalog")) return Promise.resolve({ items: CATALOG });
    if (path.includes("type=character")) return Promise.resolve(CAST);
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

describe("메인 테마 BGM", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("가진 트랙은 고를 수 있고, 미보유 트랙은 고를 수 없다", async () => {
    // 구매는 앱 상점에서 한다 — 여기서 결제 흐름을 흉내 내면 두 번째 결제 경로가 된다.
    server();
    renderEditor();

    await waitFor(() => expect(screen.getByText("달빛 왈츠")).toBeInTheDocument());
    expect(screen.getByText("폭풍 서곡")).toBeInTheDocument();
    expect(screen.getAllByText(i18n.t("audio.pick"))).toHaveLength(1);
    expect(screen.getByText(i18n.t("audio.unowned"))).toBeInTheDocument();
  });

  it("고른 트랙이 발행 매핑이 읽는 자리에 저장된다", async () => {
    const calls = server();
    renderEditor();

    await waitFor(() => expect(screen.getByText("달빛 왈츠")).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("audio.pick")));

    await waitFor(() => {
      const patch = calls.find((c) => c.method === "PATCH");
      expect(patch?.body).toEqual({
        base_updated_at: WORK.updated_at,
        data: {
          publish_settings: {
            audio: { theme_bgm: { url: "https://cdn/owned.mp3", catalog_item_id: "bgm_owned" } },
          },
        },
        order: undefined,
      });
    });
  });

  it("이미 고른 테마는 들어볼 수 있고 해제된다", async () => {
    const calls = server({
      ...WORK,
      publish_settings: { audio: { theme_bgm: { url: "https://cdn/owned.mp3" } } },
    });
    renderEditor();

    await waitFor(() =>
      expect(screen.getByTestId("theme-preview")).toHaveAttribute("src", "https://cdn/owned.mp3"),
    );

    fireEvent.click(screen.getByText(i18n.t("audio.clear")));

    // 해제는 null로 나간다 — 서버의 깊은 병합에서 키를 지우는 방법이 그것이고,
    // 발행 매핑은 빈 값을 "테마 없음"으로 읽는다.
    await waitFor(() => {
      const patch = calls.find((c) => c.method === "PATCH");
      expect((patch?.body as { data: { publish_settings: { audio: { theme_bgm: unknown } } } })
        .data.publish_settings.audio.theme_bgm).toBeNull();
    });
  });

  it("Work가 참조하는 인물에만 정서 BGM을 묻는다", async () => {
    // 참조하지 않는 인물의 트랙은 발행 때 버려진다 — 물어보면 사라질 답을 받는 셈이다.
    server({ ...WORK, refs: [{ node_id: "nd_c1" }] });
    renderEditor();

    await waitFor(() =>
      expect(screen.getByText(i18n.t("audio.characterTitle"))).toBeInTheDocument(),
    );
    expect(screen.getByText("리나")).toBeInTheDocument();
    expect(screen.queryByText("세라")).not.toBeInTheDocument();
  });

  it("인물 정서 트랙은 node_id로 저장된다", async () => {
    // 층마다 키가 다르다: 여기는 node_id, 발행이 이름으로, content가 char_ id로 바꾼다.
    // 이름으로 저장하면 인물 이름을 고칠 때 트랙이 딸려오지 않는다.
    const calls = server({ ...WORK, refs: [{ node_id: "nd_c1" }] });
    renderEditor();

    await waitFor(() =>
      expect(screen.getByText(i18n.t("audio.characterTitle"))).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByLabelText(i18n.t("audio.emotion.희")), {
      target: { value: "https://cdn/owned.mp3" },
    });

    await waitFor(() => {
      const patch = calls.find((c) => c.method === "PATCH");
      expect(patch?.body).toMatchObject({
        data: {
          publish_settings: {
            audio: { character_bgm: { nd_c1: { "희": { url: "https://cdn/owned.mp3" } } } },
          },
        },
      });
    });
  });

  it("정서 선택지에 미보유 트랙은 없다", async () => {
    server({ ...WORK, refs: [{ node_id: "nd_c1" }] });
    renderEditor();

    await waitFor(() =>
      expect(screen.getByText(i18n.t("audio.characterTitle"))).toBeInTheDocument(),
    );
    const select = screen.getByLabelText(i18n.t("audio.emotion.노"));
    expect(select).toHaveTextContent("달빛 왈츠");
    expect(select).not.toHaveTextContent("폭풍 서곡");
  });

  it("work가 아닌 노드에는 뜨지 않는다", async () => {
    // 테마는 작품 단위 설정이다. 인물·씬 편집 화면에 있을 이유가 없다.
    server({ ...WORK, node_id: "nd_c", type: "character", static: { name: "리나" } });
    renderEditor();

    await waitFor(() => expect(screen.getByDisplayValue("리나")).toBeInTheDocument());
    expect(screen.queryByText(i18n.t("audio.title"))).not.toBeInTheDocument();
  });
});
