// 버전 패널 — 목록이 뜨고, 복원이 확인을 거쳐 서버로 나가는가.
//
// 복원은 편집 중인 초안을 덮는 동작이라, 화면에서 확인해야 하는 것은 두 가지다:
// 물어보고 나가는가, 그리고 취소하면 정말 안 나가는가.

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

const NODE = {
  node_id: "nd_1",
  type: "character",
  owner_uid: "u",
  version: 3,
  order: 0,
  updated_at: "2026-08-17T00:00:00Z",
  static: { name: "리나" },
};

function server() {
  const calls: string[] = [];
  vi.mocked(api).mockImplementation((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path.endsWith("/versions")) {
      return Promise.resolve([
        { version_no: 1, event: "publish", created_at: "2026-08-01T00:00:00Z" },
        { version_no: 2, event: "restore", created_at: "2026-08-02T00:00:00Z" },
      ]);
    }
    if (path.includes("/versions/") && path.endsWith("/restore")) {
      return Promise.resolve({ ...NODE, static: { name: "리나" } });
    }
    if (path.endsWith("/ref-updates")) return Promise.resolve([]);
    if (path.includes("type=")) return Promise.resolve([]);
    return Promise.resolve(NODE);
  });
  return calls;
}

function renderEditor() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/nodes/nd_1"]}>
        <Routes>
          <Route path="/nodes/:nodeId" element={<NodeEditor />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("버전 패널", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("얼린 판을 목록으로 보여준다", async () => {
    server();
    renderEditor();

    await waitFor(() => expect(screen.getByText("v1")).toBeInTheDocument());
    expect(screen.getByText("v2")).toBeInTheDocument();
    expect(screen.getByText("publish")).toBeInTheDocument();
  });

  it("확인을 받고 나서 복원을 보낸다", async () => {
    const calls = server();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderEditor();

    await waitFor(() => expect(screen.getByText("v1")).toBeInTheDocument());
    fireEvent.click(screen.getAllByText(i18n.t("versions.restore"))[0]);

    expect(confirm).toHaveBeenCalled();
    await waitFor(() =>
      expect(calls).toContain("POST /api/v1/studio/nodes/nd_1/versions/1/restore"),
    );
  });

  it("취소하면 아무것도 보내지 않는다", async () => {
    // 편집 중인 초안을 덮는 동작이다 — 취소가 취소여야 한다.
    const calls = server();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderEditor();

    await waitFor(() => expect(screen.getByText("v1")).toBeInTheDocument());
    fireEvent.click(screen.getAllByText(i18n.t("versions.restore"))[0]);

    // mutate()는 비동기다 — 바로 검사하면 나간 요청도 아직 기록되지 않아 통과한다.
    // 큐가 비워질 때까지 기다린 뒤에 봐야 "안 보냈다"가 실제로 검사된다.
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.filter((c) => c.includes("/restore"))).toEqual([]);
  });
});
