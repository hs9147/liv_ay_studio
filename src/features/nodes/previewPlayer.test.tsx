import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", () => ({ api: vi.fn() }));

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { PreviewPlayer } from "./PreviewPlayer";
import { StudioNode } from "./useNodes";

function node(id: string, type: StudioNode["type"], fields: Record<string, unknown> = {}): StudioNode {
  return { node_id: id, type, owner_uid: "u", version: 1, order: 0, updated_at: "t", ...fields };
}

const s1 = node("s1", "scene", { order: 1, title: "First scene", text: "First body", character_refs: ["c"] });
const s2 = node("s2", "scene", { order: 2, title: "Second scene", text: "Second body" });
const character = node("c", "character", { static: { name: "Hero" } });

function server(work: StudioNode, others: StudioNode[], failNode?: string) {
  const all = [work, ...others];
  vi.mocked(api).mockImplementation(async (path) => {
    if (path === "/api/v1/studio/nodes") {
      // 목록에는 씬 본문이 없다. 실제 본문 GET을 빠뜨리면 이 테스트가 잡는다.
      return all.map((n) => ({ ...n, text: undefined }));
    }
    const id = path.split("/").at(-1);
    if (id === failNode) throw new Error("read failed");
    const value = all.find((n) => n.node_id === id);
    if (!value) throw new Error(`Unknown node ${id}`);
    return value;
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[`/preview/${work.node_id}`]}>
        <Link to="/preview/other">Other work</Link>
        <Routes><Route path="/preview/:workId" element={<PreviewPlayer />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("VN preview reference traversal", () => {
  beforeEach(async () => { vi.mocked(api).mockReset(); await i18n.changeLanguage("ko"); });

  it("loads scenes referenced by an event, including body and scene-only characters", async () => {
    const event = node("e", "event", { scene_refs: [{ node_id: "s2" }, { node_id: "s1" }] });
    server(node("work", "work", { refs: [{ node_id: "e" }] }), [event, s1, s2, character]);
    await screen.findByText("First body");
    expect(screen.getByText("Hero")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("preview.next") }));
    await screen.findByText("Second body");
    expect(screen.getByRole("button", { name: i18n.t("preview.next") })).toBeDisabled();
  });

  it("supports scene.event_ref and string work refs without duplicating a scene", async () => {
    const event = node("e", "event", { scene_refs: ["s1"] });
    server(node("work", "work", { refs: ["e", "s1"] }),
      [event, { ...s1, event_ref: "e" }, character]);
    await screen.findByText("First body");
    expect(screen.getByText(i18n.t("preview.scene", { n: 1, total: 1 }))).toBeInTheDocument();
  });

  it("also reads imported scenes whose events have no scene_refs", async () => {
    const event = node("e", "event");
    server(node("work", "work", { refs: [{ node_id: "e" }, { node_id: "s1" }] }),
      [event, { ...s1, event_ref: "e" }, character]);
    await screen.findByText("First body");
  });

  it("retries a failed body load", async () => {
    server(node("work", "work", { refs: ["s2"] }), [s2], "s2");
    await screen.findByRole("alert");
    vi.mocked(api).mockImplementation(async (path) =>
      path.endsWith("/nodes") ? [s2] : path.endsWith("/work")
        ? node("work", "work", { refs: ["s2"] }) : s2);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("common.retry") }));
    await screen.findByText("Second body");
  });

  it("starts a different work at its first scene", async () => {
    const other = node("other", "work", { refs: ["s1", "s2"] });
    server(node("work", "work", { refs: ["s1", "s2"] }), [s1, s2, character, other]);
    await screen.findByText("First body");
    fireEvent.click(screen.getByRole("button", { name: i18n.t("preview.next") }));
    await screen.findByText("Second body");
    fireEvent.click(screen.getByRole("link", { name: "Other work" }));
    await waitFor(() => expect(screen.getByText("First body")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: i18n.t("preview.prev") })).toBeDisabled();
  });
});
