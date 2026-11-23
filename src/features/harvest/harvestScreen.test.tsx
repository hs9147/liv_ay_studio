// 거두기 화면 — 세계를 고르고 사건을 읽어 초벌을 고친 뒤 새 작품에 담는다.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});
vi.mock("./society", async () => {
  const fx = (await import("./fixtures/main-events.json")).default;
  return {
    societyConfigured: true,
    fetchWorlds: vi.fn(async () => [fx.world]),
    fetchEvents: vi.fn(async () => fx.events.events),
  };
});
const navigate = vi.fn();
vi.mock("react-router-dom", async (importOriginal) => {
  const mod = await importOriginal<typeof import("react-router-dom")>();
  return { ...mod, useNavigate: () => navigate };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { HarvestScreen } from "./HarvestScreen";

describe("HarvestScreen", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    navigate.mockReset();
  });

  it("reads events, lets the author drop and edit drafts, and saves into a new work", async () => {
    const posts: { type: string; data: Record<string, unknown> }[] = [];
    vi.mocked(api).mockImplementation(async (_path: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return { node_id: `nd_${posts.length}` };
      }
      return [];
    });
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter><HarvestScreen /></MemoryRouter>
      </QueryClientProvider>,
    );

    await screen.findByRole("option", { name: "main" });
    fireEvent.change(screen.getByRole("combobox", { name: /세계/ }), { target: { value: "main" } });
    fireEvent.change(screen.getByLabelText("시작"), { target: { value: "2026-11-25T03:00" } });
    fireEvent.change(screen.getByLabelText("끝"), { target: { value: "2026-11-25T05:00" } });
    fireEvent.click(screen.getByRole("button", { name: "사건 읽기" }));

    expect(await screen.findByText("새 사건 6개 · 이미 거둔 사건 0개")).toBeInTheDocument();
    // 하루를 버리고, 노에 이름을 고친다.
    fireEvent.change(screen.getByDisplayValue("노에"), { target: { value: "노에(초벌)" } });
    fireEvent.click(screen.getAllByRole("checkbox")[4]);   // 장소 2개 · 세계 · 노에 · 하루
    fireEvent.click(screen.getByRole("button", { name: "작품에 담기" }));

    await waitFor(() => expect(navigate).toHaveBeenCalled());
    const chars = posts.filter((p) => p.type === "character");
    expect(chars.map((c) => c.data.static)).toEqual([{ name: "노에(초벌)" }]);
    const work = posts[posts.length - 1];
    expect(work.type).toBe("work");
    expect(work.data.publish_settings).toBeUndefined();
    const nodes = posts.slice(0, -1);
    expect(nodes.every((p) => (p.data.provenance as { source: string }).source === "society")).toBe(true);
    expect(navigate).toHaveBeenCalledWith(`/works/nd_${posts.length}`);
  });
});
