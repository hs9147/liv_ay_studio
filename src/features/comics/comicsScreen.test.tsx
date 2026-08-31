// 웹툰·코믹스 목록 — 무엇이 이미 컷으로 짜여 있고, 레이아웃 선택이 무엇을 저장하는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { EPISODE, EPISODE_LABEL, HIERARCHY, SERIES, SERIES_LABEL } from "../../test/hierarchy";
import { ComicsScreen } from "./ComicsScreen";

const CUT = {
  cut_id: "cut_1", background: null,
  characters: [], bubbles: [{ speaker: null, text: "비가 내렸다", kind: "narration" }],
};
const SCENE = {
  node_id: "nd_s1", type: "scene", owner_uid: "u", version: 1, order: 0,
  updated_at: "t", title: "첫 씬", cuts: [CUT],
};
// 컷이 없는 씬 — 씬은 있는데 아직 웹툰이 아닌 상태.
const BARE_SCENE = {
  node_id: "nd_s2", type: "scene", owner_uid: "u", version: 1, order: 1, updated_at: "t", title: "빈 씬",
};
const DRAWN = {
  node_id: "nd_w1", type: "work", owner_uid: "u", version: 2, order: 0,
  updated_at: "2026-08-20T00:00:00Z", title: "달빛 아래",
  refs: [{ node_id: "nd_s1" }],
  publish_settings: { multiplayer: { max_players: 1 } },
};
const NOT_DRAWN = {
  node_id: "nd_w2", type: "work", owner_uid: "u", version: 1, order: 1,
  updated_at: "t", title: "아직 씬만", refs: [{ node_id: "nd_s2" }],
};

const ALL = [DRAWN, NOT_DRAWN, SCENE, BARE_SCENE];

function server(works: unknown[] = [DRAWN, NOT_DRAWN], all: unknown[] = ALL) {
  vi.mocked(api).mockImplementation((path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return Promise.resolve({ ...DRAWN, updated_at: "t2" });
    return Promise.resolve(path.includes("type=work") ? works : all);
  });
}

function renderScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <ComicsScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("웹툰·코믹스 목록 — 작품과 회차", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("담는 작품은 목록에 서지 않고, 회차가 작품 이름과 함께 선다", async () => {
    // 시리즈는 씬도 컷도 없다 — 목록에 서면 「컷 0개」짜리 빈 줄이 된다.
    server([DRAWN, NOT_DRAWN, SERIES, EPISODE], [...ALL, ...HIERARCHY]);
    renderScreen();

    expect(await screen.findByText(EPISODE_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(SERIES_LABEL)).toBeNull();
  });
});

describe("웹툰·코믹스 목록", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("씬 수가 아니라 컷 수를 센다", async () => {
    // 씬이 있어도 컷이 없으면 아직 웹툰이 아니다 — 전자책과 갈라지는 자리.
    server();
    renderScreen();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    expect(screen.getByText(i18n.t("comics.cuts", { count: 1 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("comics.cuts", { count: 0 }))).toBeInTheDocument();
  });

  it("컷이 없어도 열린다 — 여는 곳이 만들러 가는 길의 첫 걸음이다", async () => {
    // 컷이 없다고 문을 잠그면 작가는 씬을 이름으로 짚으러 노드 목록으로 나가야 한다.
    server();
    renderScreen();

    await waitFor(() => expect(screen.getByText("아직 씬만")).toBeInTheDocument());
    expect(screen.getByText(i18n.t("comics.noCutsYet"))).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: i18n.t("comics.open") })).toHaveLength(2);
  });

  it("레이아웃은 컷이 있는 작품에만 고를 것이 생긴다", async () => {
    server();
    renderScreen();

    await waitFor(() => expect(screen.getByText("아직 씬만")).toBeInTheDocument());
    expect(screen.getAllByRole("button", { name: i18n.t("comics.layout.webtoon") })).toHaveLength(1);
  });

  it("레이아웃을 고르면 나머지 발행 설정을 들고 저장한다", async () => {
    // publish_settings는 통째로 덮인다 — 멀티 설정이 여기서 날아가면 조용히 사라진다.
    server();
    renderScreen();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: i18n.t("comics.layout.comics") }));

    await waitFor(() =>
      expect(vi.mocked(api)).toHaveBeenCalledWith(
        "/api/v1/studio/nodes/nd_w1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    const patch = vi.mocked(api).mock.calls.find((c) => c[1]?.method === "PATCH");
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({
      base_updated_at: "2026-08-20T00:00:00Z",
      data: { publish_settings: { multiplayer: { max_players: 1 }, comic_layout: "comics" } },
    });
  });

  it("이미 고른 레이아웃이 눌린 채로 보인다", async () => {
    server([{ ...DRAWN, publish_settings: { comic_layout: "comics" } }]);
    renderScreen();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: i18n.t("comics.layout.comics") }))
      .toHaveAttribute("aria-pressed", "true");
  });

  it("작품이 없으면 그렇다고 말한다", async () => {
    server([], []);
    renderScreen();

    await waitFor(() => expect(screen.getByText(i18n.t("comics.none"))).toBeInTheDocument());
  });
});
