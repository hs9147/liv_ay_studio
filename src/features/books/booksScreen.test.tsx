// 전자책 목록 — 무엇이 책이 될 수 있고, 무엇이 안 되는가.
//
// 씬이 없는 작품에 내보내기 버튼을 주면 **빈 책이 나온다.** 챕터가 씬에서 나오기
// 때문이고, 그건 오류 없이 일어난다 — 그래서 이 화면의 검사는 대부분 그 구분에 있다.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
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
import { BooksScreen } from "./BooksScreen";

const SCENE = {
  node_id: "nd_s1", type: "scene", owner_uid: "u", version: 1, order: 0,
  updated_at: "2026-08-20T00:00:00Z", title: "첫 씬",
};
const CHARACTER = {
  node_id: "nd_c1", type: "character", owner_uid: "u", version: 1, order: 0,
  updated_at: "2026-08-20T00:00:00Z", static: { name: "리나" },
};
// 참조에 인물이 섞여 있다 — 참조 수를 세면 씬 수와 달라진다(그게 요점이다).
const WITH_SCENES = {
  node_id: "nd_w1", type: "work", owner_uid: "u", version: 2, order: 0,
  updated_at: "2026-08-20T00:00:00Z", title: "달빛 아래",
  refs: [{ node_id: "nd_s1" }, { node_id: "nd_c1" }],
};
const EMPTY_WORK = {
  node_id: "nd_w2", type: "work", owner_uid: "u", version: 1, order: 1,
  updated_at: "2026-08-20T00:00:00Z", title: "빈 작품", refs: [],
};

function server(works: unknown[] = [WITH_SCENES, EMPTY_WORK],
                all: unknown[] = [WITH_SCENES, EMPTY_WORK, SCENE, CHARACTER]) {
  vi.mocked(api).mockImplementation((path: string) =>
    Promise.resolve(path.includes("type=work") ? works : all));
}

function renderScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <BooksScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("전자책 목록 — 작품과 회차", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("담는 작품은 목록에 서지 않고, 회차가 작품 이름과 함께 선다", async () => {
    server([WITH_SCENES, EMPTY_WORK, SERIES, EPISODE],
           [WITH_SCENES, EMPTY_WORK, SCENE, CHARACTER, ...HIERARCHY]);
    renderScreen();

    expect(await screen.findByText(EPISODE_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(SERIES_LABEL)).toBeNull();
  });
});

describe("전자책 목록", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("작품마다 씬 수를 세어 보여준다", async () => {
    server();
    renderScreen();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    expect(screen.getByText(i18n.t("books.scenes", { count: 1 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("books.scenes", { count: 0 }))).toBeInTheDocument();
  });

  it("씬이 없는 작품에는 내보내기를 주지 않는다", async () => {
    // 주면 빈 책이 나온다 — 오류 없이.
    server();
    renderScreen();

    await waitFor(() => expect(screen.getByText("빈 작품")).toBeInTheDocument());
    expect(screen.getByText(i18n.t("books.noScenes"))).toBeInTheDocument();
    // 내보내기 버튼은 씬 있는 작품 몫으로 한 벌만.
    expect(screen.getAllByText(i18n.t("export.epubLocale", { locale: "ko" }))).toHaveLength(1);
  });

  it("작품만 나온다 — 씬·인물은 목록이 아니다", async () => {
    server();
    renderScreen();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    expect(screen.queryByText("첫 씬")).not.toBeInTheDocument();
  });

  it("작품이 없으면 그렇다고 말한다", async () => {
    server([], []);
    renderScreen();

    await waitFor(() => expect(screen.getByText(i18n.t("books.none"))).toBeInTheDocument());
  });
});
