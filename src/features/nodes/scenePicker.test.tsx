// 만들 자리 고르기 — 사건을 고르면 그 사건의 씬이 나오고, 씬은 편집 화면으로 간다.
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));

import i18n from "../../i18n";
import { ScenePicker } from "./ScenePicker";
import { StudioNode } from "./useNodes";

const node = (over: Partial<StudioNode> & Pick<StudioNode, "type" | "node_id">) =>
  ({ owner_uid: "u", version: 1, order: 0, updated_at: "t", ...over }) as StudioNode;

const S1 = node({ node_id: "nd_s1", type: "scene", order: 0, title: "골목", cuts: [{ cut_id: "c1" }] });
const S2 = node({ node_id: "nd_s2", type: "scene", order: 1, title: "옥상" });
const S9 = node({ node_id: "nd_s9", type: "scene", order: 9, title: "떠도는 씬" });
const E1 = node({
  node_id: "nd_e1", type: "event", order: 0, name: "첫 만남",
  scene_refs: [{ node_id: "nd_s1" }, { node_id: "nd_s2" }],
});
const E2 = node({ node_id: "nd_e2", type: "event", order: 1, name: "결전", scene_refs: [] });

const WORK = node({
  node_id: "nd_w", type: "work", title: "달빛",
  refs: [{ node_id: "nd_e1" }, { node_id: "nd_e2" }, { node_id: "nd_s9" }],
});

const cutCount = (scene: StudioNode) =>
  ((scene.cuts as unknown[] | undefined) ?? []).length;

function renderPicker(all: StudioNode[]) {
  return render(
    <MemoryRouter>
      <ScenePicker work={WORK} all={all} countOf={cutCount} countKey="comics.cuts" />
    </MemoryRouter>,
  );
}

describe("만들 자리 고르기", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
  });

  it("사건을 늘어놓고, 고르기 전에는 씬을 펼치지 않는다", () => {
    renderPicker([S1, S2, S9, E1, E2]);
    expect(screen.getByRole("button", { name: /첫 만남/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /결전/ })).toBeInTheDocument();
    expect(screen.getByText(i18n.t("scenePicker.pickEvent"))).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "골목" })).toBeNull();
  });

  it("사건을 고르면 그 사건의 씬이 편집 화면으로 이어진다", () => {
    renderPicker([S1, S2, S9, E1, E2]);
    fireEvent.click(screen.getByRole("button", { name: /첫 만남/ }));

    expect(screen.getByRole("link", { name: "골목" })).toHaveAttribute("href", "/nodes/nd_s1");
    expect(screen.getByRole("link", { name: "옥상" })).toHaveAttribute("href", "/nodes/nd_s2");
  });

  it("씬마다 이미 몇 개 만들어 뒀는지 붙는다", () => {
    renderPicker([S1, S2, S9, E1, E2]);
    fireEvent.click(screen.getByRole("button", { name: /첫 만남/ }));
    expect(screen.getByText(i18n.t("comics.cuts", { count: 1 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("comics.cuts", { count: 0 }))).toBeInTheDocument();
  });

  it("씬이 없는 사건은 비었다고 말한다 — 목록이 그냥 사라지지 않는다", () => {
    renderPicker([S1, S2, S9, E1, E2]);
    fireEvent.click(screen.getByRole("button", { name: /결전/ }));
    expect(screen.getByText(i18n.t("scenePicker.noScenes"))).toBeInTheDocument();
  });

  it("사건에 안 묶인 씬은 「사건 없음」에서 고른다", () => {
    renderPicker([S1, S2, S9, E1, E2]);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(i18n.t("scenePicker.noEvent")) }));
    expect(screen.getByRole("link", { name: "떠도는 씬" })).toHaveAttribute("href", "/nodes/nd_s9");
  });

  it("집합이 하나뿐이면 고르라고 하지 않고 펼쳐 둔다", () => {
    const solo = node({ node_id: "nd_w", type: "work", refs: [{ node_id: "nd_e1" }] });
    render(
      <MemoryRouter>
        <ScenePicker work={solo} all={[S1, S2, E1]} countOf={cutCount} countKey="comics.cuts" />
      </MemoryRouter>,
    );
    expect(screen.getByRole("link", { name: "골목" })).toBeInTheDocument();
    expect(screen.queryByText(i18n.t("scenePicker.pickEvent"))).toBeNull();
  });

  it("사건도 씬도 없으면 그렇다고 말한다", () => {
    const bare = node({ node_id: "nd_w", type: "work", refs: [] });
    render(
      <MemoryRouter>
        <ScenePicker work={bare} all={[]} countOf={cutCount} countKey="comics.cuts" />
      </MemoryRouter>,
    );
    expect(screen.getByText(i18n.t("scenePicker.empty"))).toBeInTheDocument();
  });
});
