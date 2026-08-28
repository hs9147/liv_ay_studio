// 재구독 복원 (A-2 ②) — 목록이 빈 자리에서만, 있을 때만.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { fireEvent } from "@testing-library/dom";
import { createElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { RestorePanel } from "./RestorePanel";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return createElement(QueryClientProvider, { client: qc }, children);
}

describe("이관본 복원", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("이관본이 없으면 아무것도 그리지 않는다", async () => {
    vi.mocked(api).mockResolvedValue({ exists: false });
    const { container } = render(<RestorePanel />, { wrapper });
    await waitFor(() => expect(api).toHaveBeenCalled());
    expect(container.querySelector(".restore-archive")).toBeNull();
  });

  it("이관본이 있으면 되살리기를 청할 수 있다", async () => {
    vi.mocked(api).mockImplementation(async (_path: string, init?: RequestInit) =>
      init?.method === "POST" ? { nodes: 3 } : { exists: true, archived_at: "2026-07-01T00:00:00Z", nodes: 3 },
    );
    render(<RestorePanel />, { wrapper });

    const button = await screen.findByText(i18n.t("archive.restore"));
    fireEvent.click(button);

    await waitFor(() =>
      expect(vi.mocked(api).mock.calls.some(
        ([p, init]) => p === "/api/v1/studio/archive/restore" && (init as RequestInit)?.method === "POST",
      )).toBe(true),
    );
  });
});
