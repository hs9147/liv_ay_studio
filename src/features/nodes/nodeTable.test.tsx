// 노드 목록 — 표로 훑어본다. 종류·이름·판·수정일이 열로 서고, 이름을 누르면 열린다.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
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
import { NodeListScreen } from "./NodeListScreen";

const NODES = [
  { node_id: "nd_1", type: "character", owner_uid: "u", version: 3, order: 0,
    updated_at: "2026-08-17T00:00:00Z", static: { name: "리나" } },
  { node_id: "nd_2", type: "scene", owner_uid: "u", version: 1, order: 1,
    updated_at: "2026-08-18T00:00:00Z", title: "" },
  // 작품은 자식을 refs로 가리킨다 — nd_1만 이 작품 소속이고 nd_2는 어디에도 안 묶였다.
  { node_id: "nd_w", type: "work", owner_uid: "u", version: 1, order: 2,
    updated_at: "2026-08-19T00:00:00Z", title: "달빛 아래",
    refs: [{ node_id: "nd_1" }] },
];

function renderList(nodes: unknown[] = NODES) {
  vi.mocked(api).mockImplementation((path: string) => {
    if (path.endsWith("/import/candidates")) return Promise.resolve([]);
    // 타입으로 거른 조회는 그 타입만 돌려준다 — 실제 서버와 같게.
    if (path.includes("/studio/nodes?type=")) {
      const ty = path.split("type=")[1];
      return Promise.resolve((nodes as { type: string }[]).filter((n) => n.type === ty));
    }
    if (path.includes("/studio/nodes")) return Promise.resolve(nodes);
    return Promise.resolve([]);
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NodeListScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** 표의 자료 행(헤더 행 제외). */
async function rows() {
  const table = await screen.findByRole("table");
  return within(table).getAllByRole("row").slice(1);
}

describe("노드 표", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    navigate.mockClear();
  });

  it("종류·이름·판·수정일을 열로 세운다", async () => {
    renderList();
    const table = await screen.findByRole("table");
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    for (const key of ["type", "work", "name", "version", "updated"]) {
      expect(headers).toContain(i18n.t(`nodes.column.${key}`));
    }
    // 작품명은 종류 바로 다음이다.
    expect(headers.indexOf(i18n.t("nodes.column.work")))
      .toBe(headers.indexOf(i18n.t("nodes.column.type")) + 1);
  });

  it("노드가 속한 작품 이름을 보여준다", async () => {
    renderList();
    const [first] = await rows();
    expect(within(first).getByText("달빛 아래")).toBeInTheDocument();
  });

  it("어느 작품에도 안 묶인 노드는 작품명을 비워 둔다", async () => {
    renderList();
    const [, second] = await rows(); // nd_2 — refs에 없다
    expect(within(second).queryByText("달빛 아래")).toBeNull();
  });

  it("타입으로 걸러도 작품명이 남는다", async () => {
    // 거른 조회에는 work 노드가 없다 — 귀속은 전체 목록에서 와야 한다.
    renderList();
    await screen.findByRole("table");
    fireEvent.click(screen.getByRole("button", { name: i18n.t("editor.type.character") }));
    await waitFor(async () => {
      const [only] = await rows();
      expect(within(only).getByText("달빛 아래")).toBeInTheDocument();
    });
  });

  it("노드 하나를 한 행에 담는다", async () => {
    renderList();
    const [first] = await rows();
    expect(within(first).getByText(i18n.t("editor.type.character"))).toBeInTheDocument();
    expect(within(first).getByText("리나")).toBeInTheDocument();
    expect(within(first).getByText(i18n.t("nodes.version", { version: 3 }))).toBeInTheDocument();
  });

  it("제목이 없는 노드도 빈 칸으로 두지 않는다", async () => {
    renderList();
    const [, second] = await rows();
    expect(within(second).getByText(i18n.t("nodes.untitled"))).toBeInTheDocument();
  });

  it("이름을 누르면 그 노드를 연다", async () => {
    renderList();
    const [first] = await rows();
    fireEvent.click(within(first).getByText("리나"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/nodes/nd_1"));
  });

  it("노드가 없으면 표 대신 그렇다고 말한다", async () => {
    renderList([]);
    await waitFor(() => expect(screen.getByText(i18n.t("nodes.empty"))).toBeInTheDocument());
    expect(screen.queryByRole("table")).toBeNull();
  });
});
