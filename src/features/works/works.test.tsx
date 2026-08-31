// 작업 공간 — 작품이 서고, 그 아래 회차가 서고, 회차에서 작업으로 나간다.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

const navigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const mod = await importOriginal<typeof import("react-router-dom")>();
  return { ...mod, useNavigate: () => navigate };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { StudioNode, episodesOf, seriesList, seriesOf } from "../nodes/useNodes";
import { EpisodeScreen } from "./EpisodeScreen";
import { WorkScreen } from "./WorkScreen";
import { WorkspaceScreen } from "./WorkspaceScreen";

const node = (over: Partial<StudioNode> & Pick<StudioNode, "type" | "node_id">) =>
  ({ owner_uid: "u", version: 1, order: 0, updated_at: "t", ...over }) as StudioNode;

const SERIES = node({
  node_id: "nd_series", type: "work", title: "달빛 아래", kind: "reel",
  refs: [{ node_id: "nd_ep1" }, { node_id: "nd_ep2" }],
});
const EP1 = node({
  node_id: "nd_ep1", type: "work", title: "첫 만남", order: 0,
  refs: [{ node_id: "nd_s1" }],
});
const EP2 = node({ node_id: "nd_ep2", type: "work", title: "결전", order: 1, refs: [] });
const LONE = node({ node_id: "nd_lone", type: "work", title: "혼자 선 작품" });
const SCENE = node({
  node_id: "nd_s1", type: "scene", title: "골목",
  cuts: [{ cut_id: "c1" }], shots: [{ shot_id: "s1" }, { shot_id: "s2" }],
});

const ALL = [SERIES, EP1, EP2, LONE, SCENE];

function server(nodes: unknown[] = ALL) {
  vi.mocked(api).mockImplementation(async (_path: string, init?: RequestInit) => {
    if (init?.method === "POST") return { ...node({ node_id: "nd_new", type: "work" }), title: "새것" };
    if (init?.method === "PATCH") return { ...SERIES, updated_at: "t2" };
    return nodes;
  });
}

function renderAt(ui: React.ReactElement, path: string, route: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={route} element={ui} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("작품과 회차를 가르는 규칙", () => {
  it("어느 작품의 refs에도 없으면 작품, 있으면 회차다", () => {
    expect(seriesList(ALL).map((w) => w.node_id)).toEqual(["nd_series", "nd_lone"]);
    expect(episodesOf(SERIES, ALL).map((w) => w.node_id)).toEqual(["nd_ep1", "nd_ep2"]);
  });

  it("회차는 자기 작품을 안다", () => {
    expect(seriesOf(EP1, ALL)?.node_id).toBe("nd_series");
    expect(seriesOf(LONE, ALL)).toBeNull();
  });

  it("작품이 자기를 가리켜도 회차로 세지 않는다", () => {
    const selfish = node({ node_id: "nd_x", type: "work", refs: [{ node_id: "nd_x" }] });
    expect(seriesOf(selfish, [selfish])).toBeNull();
  });
});

describe("작업 공간", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    navigate.mockClear();
  });

  it("부모 없는 작품만 세우고, 회차 수를 붙인다", async () => {
    server();
    renderAt(<WorkspaceScreen />, "/works", "/works");

    expect(await screen.findByText("달빛 아래")).toBeInTheDocument();
    expect(screen.getByText(i18n.t("works.episodes", { count: 2 }))).toBeInTheDocument();
    // 회차는 여기 서지 않는다 — 자기 작품 안에서 보인다.
    expect(screen.queryByText("첫 만남")).toBeNull();
    expect(screen.getByText(i18n.t("works.noEpisodesYet"))).toBeInTheDocument();
  });

  it("작품을 만들면 그 안으로 데려간다", async () => {
    server();
    renderAt(<WorkspaceScreen />, "/works", "/works");
    await screen.findByText("달빛 아래");

    fireEvent.change(screen.getByLabelText(i18n.t("works.newTitle")), {
      target: { value: "새 작품" },
    });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("works.create") }));

    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/works/nd_new"));
  });

  it("이름이 없으면 만들 수 없다", async () => {
    server();
    renderAt(<WorkspaceScreen />, "/works", "/works");
    await screen.findByText("달빛 아래");
    expect(screen.getByRole("button", { name: i18n.t("works.create") })).toBeDisabled();
  });
});

describe("작품 화면", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("회차를 번호와 함께 순서대로 세운다", async () => {
    server();
    renderAt(<WorkScreen />, "/works/nd_series", "/works/:workId");

    const items = await screen.findAllByRole("listitem");
    expect(items.map((n) => n.textContent?.split("·")[0].trim()))
      .toEqual([i18n.t("works.episodeNo", { no: 1 }), i18n.t("works.episodeNo", { no: 2 })]);
    expect(screen.getByText(i18n.t("works.scenes", { count: 1 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("works.noScenes"))).toBeInTheDocument();
  });

  it("회차 추가는 한 요청이다 — 세우고 잇는 일을 서버가 함께 한다", async () => {
    // 둘로 나눠 하면 사이에서 끊길 때 어느 작품도 가리키지 않는 노드가 남는다.
    server();
    renderAt(<WorkScreen />, "/works/nd_series", "/works/:workId");
    await screen.findByText(/첫 만남/);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("works.addEpisode") }));

    await waitFor(() => {
      const post = vi.mocked(api).mock.calls.find(([, i]) => i?.method === "POST");
      expect(post?.[0]).toBe("/api/v1/studio/nodes/nd_series/episodes");
    });
    // refs를 클라이언트가 직접 고치지 않는다.
    expect(vi.mocked(api).mock.calls.some(([, i]) => i?.method === "PATCH")).toBe(false);
  });

  it("제목을 적으면 그대로, 비우면 서버가 짓는다", async () => {
    server();
    renderAt(<WorkScreen />, "/works/nd_series", "/works/:workId");
    await screen.findByText(/첫 만남/);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("works.addEpisode") }));
    await waitFor(() => expect(vi.mocked(api).mock.calls.some(([, i]) => i?.method === "POST")).toBe(true));
    const post = vi.mocked(api).mock.calls.find(([, i]) => i?.method === "POST");
    expect(JSON.parse(String(post?.[1]?.body)).title).toBeUndefined();
  });

  it("추가에 실패하면 그렇다고 말한다", async () => {
    vi.mocked(api).mockImplementation(async (_path: string, init?: RequestInit) => {
      if (init?.method === "POST") throw new Error("nope");
      return ALL;
    });
    renderAt(<WorkScreen />, "/works/nd_series", "/works/:workId");
    await screen.findByText(/첫 만남/);

    fireEvent.click(screen.getByRole("button", { name: i18n.t("works.addEpisode") }));
    expect(await screen.findByRole("alert"))
      .toHaveTextContent(i18n.t("works.addEpisodeFailed"));
  });

  it("회차를 빼면 refs에서만 내린다 — 노드는 지우지 않는다", async () => {
    server();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt(<WorkScreen />, "/works/nd_series", "/works/:workId");
    await screen.findByText(/첫 만남/);

    fireEvent.click(screen.getAllByRole("button", { name: i18n.t("works.removeEpisode") })[0]);

    await waitFor(() => {
      const patch = vi.mocked(api).mock.calls.find(([, i]) => i?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body)).data.refs).toEqual([{ node_id: "nd_ep2" }]);
    });
    // 삭제는 부르지 않는다.
    expect(vi.mocked(api).mock.calls.some(([, i]) => i?.method === "DELETE")).toBe(false);
  });

  it("빼기를 물어보고, 아니라고 하면 그대로 둔다", async () => {
    server();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderAt(<WorkScreen />, "/works/nd_series", "/works/:workId");
    await screen.findByText(/첫 만남/);

    fireEvent.click(screen.getAllByRole("button", { name: i18n.t("works.removeEpisode") })[0]);
    expect(vi.mocked(api).mock.calls.some(([, i]) => i?.method === "PATCH")).toBe(false);
  });

  it("없는 작품이면 없다고 말한다", async () => {
    server();
    renderAt(<WorkScreen />, "/works/nd_none", "/works/:workId");
    expect(await screen.findByRole("alert")).toHaveTextContent(i18n.t("works.notFound"));
  });
});

describe("회차 화면", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("매체 화면으로 내보내며 얼마나 만들었는지 붙인다", async () => {
    server();
    renderAt(<EpisodeScreen />, "/works/nd_series/nd_ep1", "/works/:workId/:episodeId");

    expect(await screen.findByRole("link", { name: i18n.t("works.openComics", { count: 1 }) }))
      .toHaveAttribute("href", "/comics/nd_ep1");
    expect(screen.getByRole("link", { name: i18n.t("works.openReels", { count: 2 }) }))
      .toHaveAttribute("href", "/reels/nd_ep1");
  });

  it("원문을 이 회차에 붙인다 — 새 작품을 만들지 않는다", async () => {
    // 여태 추출은 언제나 새 작품을 만들었다. 그래서 백지 회차를 채우는 길이 없었다.
    server();
    renderAt(<EpisodeScreen />, "/works/nd_series/nd_ep2", "/works/:workId/:episodeId");
    const box = await screen.findByPlaceholderText(i18n.t("extract.placeholder"));

    fireEvent.change(box, { target: { value: "가".repeat(120) } });
    fireEvent.click(screen.getByRole("button", { name: i18n.t("works.extractRun") }));

    await waitFor(() => {
      const post = vi.mocked(api).mock.calls.find(([p]) => p.includes("/extract"));
      expect(JSON.parse(String(post?.[1]?.body)).into_work_id).toBe("nd_ep2");
    });
  });

  it("원문이 짧으면 넣을 수 없다", async () => {
    server();
    renderAt(<EpisodeScreen />, "/works/nd_series/nd_ep2", "/works/:workId/:episodeId");
    await screen.findByPlaceholderText(i18n.t("extract.placeholder"));
    expect(screen.getByRole("button", { name: i18n.t("works.extractRun") })).toBeDisabled();
  });

  it("씬이 없는 회차는 어디서 씬이 생기는지 말한다", async () => {
    server();
    renderAt(<EpisodeScreen />, "/works/nd_series/nd_ep2", "/works/:workId/:episodeId");
    expect(await screen.findByText(i18n.t("works.episodeEmpty"))).toBeInTheDocument();
  });
});
