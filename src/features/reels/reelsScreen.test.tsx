// 쇼츠 목록·미리보기 — 몇 초짜리인가, 그리고 그 숫자를 어떻게 말하는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { EPISODE, EPISODE_LABEL, HIERARCHY, SERIES, SERIES_LABEL } from "../../test/hierarchy";
import { ReelsScreen } from "./ReelsScreen";
import { ReelsWorkScreen } from "./ReelsWorkScreen";
import { SHORTS_LIMIT_SECONDS } from "./shots";

function shot(id: string, seconds: number, text: string) {
  return {
    shot_id: id, cut_id: "cut_1", background: null, characters: [],
    camera: "still", seconds, speaker: null, text,
  };
}

function scene(id: string, order: number, shots: unknown[]) {
  return {
    node_id: id, type: "scene", owner_uid: "u", version: 1, order, updated_at: "t",
    title: id, shots,
  };
}

const WORK = {
  node_id: "nd_w1", type: "work", owner_uid: "u", version: 1, order: 0, updated_at: "t",
  title: "달빛 아래", refs: [{ node_id: "nd_s2" }, { node_id: "nd_s1" }],
};
const NO_SHOTS = {
  node_id: "nd_w2", type: "work", owner_uid: "u", version: 1, order: 1, updated_at: "t",
  title: "아직 씬만", refs: [],
};
const ALL = [
  WORK, NO_SHOTS,
  scene("nd_s2", 2, [shot("shot_2", 3, "나중")]),
  scene("nd_s1", 1, [shot("shot_1", 5, "먼저")]),
];

function renderScreen(ui: React.ReactElement, path = "/reels", route = "/reels") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={route} element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("쇼츠 목록 — 작품과 회차", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("담는 작품은 목록에 서지 않고, 회차가 작품 이름과 함께 선다", async () => {
    vi.mocked(api).mockImplementation((path: string) =>
      Promise.resolve(path.includes("type=work")
        ? [WORK, NO_SHOTS, SERIES, EPISODE]
        : [...ALL, ...HIERARCHY]));
    renderScreen(<ReelsScreen />);

    expect(await screen.findByText(EPISODE_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(SERIES_LABEL)).toBeNull();
  });
});

describe("쇼츠 목록", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("샷 수와 추정 길이를 함께 센다", async () => {
    vi.mocked(api).mockImplementation((path: string) =>
      Promise.resolve(path.includes("type=work") ? [WORK, NO_SHOTS] : ALL));
    renderScreen(<ReelsScreen />);

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    expect(screen.getByText(i18n.t("reels.shots", { count: 2 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("reels.length", { seconds: 8 }))).toBeInTheDocument();
    // 샷이 없는 작품도 아직 없다고 말하되, 여는 길은 막지 않는다 — 여는 곳이
    // 만들러 가는 길의 첫 걸음이다(작품 → 사건 → 씬).
    expect(screen.getByText(i18n.t("reels.noShotsYet"))).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: i18n.t("reels.open") })).toHaveLength(2);
  });

  it("쇼츠 관례 길이를 넘으면 말해 준다 — 막지는 않는다", async () => {
    const long = scene("nd_s1", 1, [shot("shot_1", SHORTS_LIMIT_SECONDS + 1, "긴 것")]);
    vi.mocked(api).mockImplementation((path: string) =>
      Promise.resolve(path.includes("type=work")
        ? [{ ...WORK, refs: [{ node_id: "nd_s1" }] }]
        : [WORK, long]));
    renderScreen(<ReelsScreen />);

    await waitFor(() =>
      expect(screen.getByText(i18n.t("reels.overLimit", { limit: SHORTS_LIMIT_SECONDS })))
        .toBeInTheDocument());
    // 넘겼어도 작품은 열린다.
    expect(screen.getByRole("link", { name: i18n.t("reels.open") })).toBeInTheDocument();
  });
});

describe("쇼츠 미리보기", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    vi.mocked(api).mockResolvedValue(ALL);
  });

  it("씬 순서대로 잇고 시작 시각을 붙인다", async () => {
    const { container } = renderScreen(
      <ReelsWorkScreen />, "/reels/nd_w1", "/reels/:workId");

    await waitFor(() => expect(container.querySelector(".cut-lines")).toHaveTextContent("먼저"));
    expect([...container.querySelectorAll(".cut-lines")].map((n) => n.textContent))
      .toEqual(["먼저", "나중"]);
    // 첫 샷이 5초라 두 번째는 5초에 시작한다.
    expect([...container.querySelectorAll(".reel-shot-meta")].map((n) => n.textContent))
      .toEqual([
        expect.stringContaining(i18n.t("reels.at", { start: 0 })),
        expect.stringContaining(i18n.t("reels.at", { start: 5 })),
      ]);
  });

  it("길이 비율을 막대 폭으로 보여준다", async () => {
    const { container } = renderScreen(
      <ReelsWorkScreen />, "/reels/nd_w1", "/reels/:workId");

    await waitFor(() => expect(container.querySelector(".cut-lines")).toHaveTextContent("먼저"));
    const slots = [...container.querySelectorAll<HTMLElement>(".reel-timeline-slot")];
    expect(slots.map((s) => s.style.flexGrow)).toEqual(["5", "3"]);
  });

  it("여기서도 길이가 추정이라고 말한다", async () => {
    renderScreen(<ReelsWorkScreen />, "/reels/nd_w1", "/reels/:workId");
    await waitFor(() =>
      expect(screen.getByText(i18n.t("shots.estimateNotice"))).toBeInTheDocument());
  });

  it("없는 작품이면 없다고 말한다", async () => {
    renderScreen(<ReelsWorkScreen />, "/reels/nd_missing", "/reels/:workId");
    await waitFor(() =>
      expect(screen.getByText(i18n.t("reels.workNotFound"))).toBeInTheDocument());
  });
});
