// 씬 → 사건 고르개 — 스튜디오에서 **관계를 만드는 첫 화면**이다.
//
// 여태 사건↔씬은 추출·이관이 만들어 준 것만 있었고, 작가가 잇는 길이 없었다.
// 관계의 정본이 씬 쪽이므로(실측: 씬 123/123이 event_ref 보유, 사건 47개 중
// scene_refs 보유 0) 고르는 자리도 씬에 둔다.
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
import { StudioNode } from "./useNodes";

const node = (over: Partial<StudioNode> & Pick<StudioNode, "type" | "node_id">) =>
  ({ owner_uid: "u", version: 1, order: 0, updated_at: "2026-08-31T00:00:00Z", ...over }) as StudioNode;

const SCENE = node({ node_id: "nd_s1", type: "scene", title: "골목", text: "비가 내렸다." });
const EVENT_A = node({ node_id: "nd_e1", type: "event", order: 0, name: "첫 만남" });
const EVENT_B = node({ node_id: "nd_e2", type: "event", order: 1, name: "결전" });

function server(scene: StudioNode = SCENE) {
  vi.mocked(api).mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return { ...scene, updated_at: "t2" };
    if (path.includes("type=event")) return [EVENT_A, EVENT_B];
    if (path.includes("type=")) return [];
    if (path.includes(`/nodes/${scene.node_id}`)) return scene;
    return [scene, EVENT_A, EVENT_B];
  });
}

function renderEditor() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/nodes/nd_s1"]}>
        <Routes><Route path="/nodes/:nodeId" element={<NodeEditor />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("씬이 속한 사건", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("작가가 만든 사건들 중에서 고른다", async () => {
    server();
    renderEditor();

    const picker = await screen.findByLabelText(i18n.t("editor.field.event"));
    expect(picker).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "첫 만남" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "결전" })).toBeInTheDocument();
    // 고르지 않은 상태가 있다 — 사건에 안 묶인 씬도 씬이다.
    expect(screen.getByRole("option", { name: i18n.t("editor.field.noEvent") })).toBeInTheDocument();
  });

  it("고르면 씬이 그 사건을 가리킨다", async () => {
    server();
    renderEditor();

    const picker = await screen.findByLabelText(i18n.t("editor.field.event"));
    fireEvent.change(picker, { target: { value: "nd_e2" } });
    // 저장은 손으로 누른다(AD5 조건부 쓰기) — 고른 것만으로는 안 나간다.
    fireEvent.click(screen.getByRole("button", { name: i18n.t("editor.saved") }));

    await waitFor(() => {
      const patch = vi.mocked(api).mock.calls.find(([, i]) => i?.method === "PATCH");
      expect(JSON.parse(String(patch?.[1]?.body)).data.event_ref).toBe("nd_e2");
    });
  });

  it("이미 이어져 있으면 그 사건이 골라진 채로 열린다", async () => {
    server(node({ ...SCENE, event_ref: "nd_e1" }));
    renderEditor();

    const picker = await screen.findByLabelText(i18n.t("editor.field.event")) as HTMLSelectElement;
    await waitFor(() => expect(picker.value).toBe("nd_e1"));
  });
});
