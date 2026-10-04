import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (original) => ({ ...await original<typeof import("../../shared/api/client")>(), api: vi.fn() }));
import { api, ApiError } from "../../shared/api/client";
import i18n from "../../i18n";
import { EditorStatusProvider, EditorStatusReadout } from "../../shared/ui/EditorStatus";
import { NodeEditor } from "./NodeEditor";

const node = { node_id: "source", type: "character", owner_uid: "u", version: 3, order: 0,
  updated_at: "2026-10-03T00:00:00Z", static: { name: "Hero" } };
function mount() {
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
    <EditorStatusProvider><MemoryRouter initialEntries={["/nodes/source"]}>
      <Routes><Route path="/nodes/:nodeId" element={<NodeEditor />} /></Routes>
      <div data-testid="status"><EditorStatusReadout /></div>
    </MemoryRouter></EditorStatusProvider>
  </QueryClientProvider>);
}
beforeEach(async () => {
  vi.restoreAllMocks(); vi.mocked(api).mockReset(); await i18n.changeLanguage("ko");
  vi.mocked(api).mockImplementation(async (path, init) => {
    if (path.includes("type=") || path.endsWith("/versions")) return [];
    if (path.endsWith("/fork")) return { ...node, node_id: "copy", version: 1 };
    if (init?.method === "PATCH") return { ...node, version: 4, static: { name: "Changed" } };
    return path.endsWith("/copy") ? { ...node, node_id: "copy", version: 1 } : node;
  });
});
it("forks only the saved node with its concurrency token and opens the copy", async () => {
  vi.spyOn(window, "confirm").mockReturnValue(true); mount();
  const button = await screen.findByText(i18n.t("fork.run"));
  await waitFor(() => expect(button).not.toBeDisabled()); fireEvent.click(button);
  await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/studio/nodes/source/fork", {
    method: "POST", body: JSON.stringify({ base_updated_at: node.updated_at }),
  }));
  await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent(i18n.t("nodes.version", { version: 1 })));
});
it("locks copying for unsaved changes and shows saved version after a successful save", async () => {
  mount(); const input = await screen.findByLabelText(i18n.t("editor.field.name"));
  await waitFor(() => expect(input).toHaveValue("Hero"));
  fireEvent.change(input, { target: { value: "Changed" } });
  expect(screen.getByText(i18n.t("fork.run"))).toBeDisabled();
  expect(screen.getByTestId("status")).toHaveTextContent(i18n.t("status.dirty"));
  fireEvent.click(screen.getByText(i18n.t("editor.saved")));
  await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent(i18n.t("status.saved")));
  expect(screen.getByTestId("status")).toHaveTextContent(i18n.t("nodes.version", { version: 4 }));
});
it("shows a conflict instead of saved when the server rejects a stale edit", async () => {
  const original = vi.mocked(api).getMockImplementation()!;
  vi.mocked(api).mockImplementation((path, init) => init?.method === "PATCH"
    ? Promise.reject(new ApiError("STUDIO_NODE_CONFLICT", 409)) : original(path, init));
  mount(); const input = await screen.findByLabelText(i18n.t("editor.field.name"));
  await waitFor(() => expect(input).toHaveValue("Hero"));
  fireEvent.change(input, { target: { value: "Changed" } }); fireEvent.click(screen.getByText(i18n.t("editor.saved")));
  await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent(i18n.t("status.conflict")));
});
