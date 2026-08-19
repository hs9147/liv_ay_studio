// 이관 — 앱 작품을 Studio로 가져오는 자리.
//
// 이관은 앱의 편집 경로를 막는 동작(A-4 마커)이라 되돌리려면 해제를 해야 한다.
// 그래서 검사도 두 가지에 몰려 있다: **묻고 나서 보내는가**, 그리고 이미 맡은 작품을
// 다시 이관하려 들지 않는가.

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const CANDIDATES = [
  { content_id: "cnt_1", title: "달빛 아래", is_adult: false, managed_by_studio: false },
  { content_id: "cnt_2", title: "이미 온 것", is_adult: false, managed_by_studio: true },
];

function server(candidates = CANDIDATES) {
  const calls: string[] = [];
  vi.mocked(api).mockImplementation((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path.endsWith("/import/candidates")) return Promise.resolve(candidates);
    if (path.includes("/import/")) return Promise.resolve({ work_node_id: "nd_new", created: {} });
    return Promise.resolve([]);
  });
  return calls;
}

function renderList() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <NodeListScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("이관", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
    navigate.mockClear();
  });

  it("이관할 수 있는 것과 이미 맡은 것을 구분해 보여준다", async () => {
    server();
    renderList();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    // 이미 맡은 작품도 목록에 남는다 — 사라지면 어디 갔는지 알 수 없다.
    expect(screen.getByText("이미 온 것")).toBeInTheDocument();
    expect(screen.getByText(i18n.t("import.alreadyManaged"))).toBeInTheDocument();
    expect(screen.getAllByText(i18n.t("import.run"))).toHaveLength(1);
  });

  it("확인을 받고 나서 이관하고, 만들어진 Work로 간다", async () => {
    const calls = server();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    renderList();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("import.run")));

    expect(confirm).toHaveBeenCalled();
    await waitFor(() => expect(calls).toContain("POST /api/v1/studio/nodes/import/cnt_1"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/nodes/nd_new"));
  });

  it("취소하면 아무것도 보내지 않는다", async () => {
    // 앱의 편집 경로를 막는 동작이다 — 취소가 취소여야 한다.
    const calls = server();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    renderList();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    fireEvent.click(screen.getByText(i18n.t("import.run")));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.filter((c) => c.startsWith("POST"))).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("이관할 것이 없으면 그렇다고 말한다", async () => {
    server([]);
    renderList();

    await waitFor(() => expect(screen.getByText(i18n.t("import.none"))).toBeInTheDocument());
  });
});
