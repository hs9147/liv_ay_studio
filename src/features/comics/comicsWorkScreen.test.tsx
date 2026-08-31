// 한 작품 미리보기 — 컷이 어느 순서로 이어지고, 여기서 바꾼 레이아웃은 어디까지 가는가.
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
import { EPISODE, EPISODE_LABEL, HIERARCHY } from "../../test/hierarchy";
import { ComicsWorkScreen } from "./ComicsWorkScreen";

function scene(id: string, order: number, line: string) {
  return {
    node_id: id, type: "scene", owner_uid: "u", version: 1, order, updated_at: "t", title: id,
    cuts: [{
      cut_id: `${id}_cut_1`, background: null, characters: [],
      bubbles: [{ speaker: null, text: line, kind: "narration" }],
    }],
  };
}

// 참조는 뒤엉킨 순서로 적혀 있다 — 이어지는 순서는 씬의 order가 정한다.
const WORK = {
  node_id: "nd_w1", type: "work", owner_uid: "u", version: 1, order: 0, updated_at: "t",
  title: "달빛 아래", refs: [{ node_id: "nd_s2" }, { node_id: "nd_s1" }],
};
const ALL = [WORK, scene("nd_s2", 2, "나중 씬"), scene("nd_s1", 1, "먼저 씬")];

function renderAt(workId = "nd_w1", nodes: unknown[] = ALL) {
  vi.mocked(api).mockResolvedValue(nodes);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/comics/${workId}`]}>
        <Routes>
          <Route path="/comics/:workId" element={<ComicsWorkScreen />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("작품 컷 미리보기", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("씬 순서대로 컷을 잇는다 — 참조에 적힌 순서가 아니라", async () => {
    const { container } = renderAt();
    await waitFor(() => expect(screen.getByText("먼저 씬")).toBeInTheDocument());
    expect([...container.querySelectorAll(".cut-lines")].map((n) => n.textContent))
      .toEqual(["먼저 씬", "나중 씬"]);
  });

  it("여기서 레이아웃을 바꾸면 보기만 바뀐다 — 저장하지 않고, 그렇다고 말한다", async () => {
    renderAt();
    await waitFor(() => expect(screen.getByText("먼저 씬")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: i18n.t("comics.layout.comics") }));

    expect(screen.getByText(i18n.t("comics.layoutPreviewOnly"))).toBeInTheDocument();
    expect(vi.mocked(api).mock.calls.some((c) => c[1]?.method === "PATCH")).toBe(false);
  });

  it("회차로 들어가면 제목이 「작품 · 회차」다 — 목록에서 부른 그 이름이다", async () => {
    renderAt(EPISODE.node_id, [...ALL, ...HIERARCHY]);
    expect(await screen.findByRole("heading", { name: EPISODE_LABEL })).toBeInTheDocument();
  });

  it("없는 작품이면 없다고 말한다", async () => {
    renderAt("nd_missing");
    await waitFor(() =>
      expect(screen.getByText(i18n.t("comics.workNotFound"))).toBeInTheDocument());
  });
});
