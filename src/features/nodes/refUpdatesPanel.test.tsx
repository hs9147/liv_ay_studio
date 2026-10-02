import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", () => ({ api: vi.fn() }));

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { RefUpdatesPanel } from "./RefUpdatesPanel";

const BASE = "/api/v1/studio/nodes/work/ref-updates";
const DIFF = {
  node_id: "char", from: 1, to: 2,
  diff: {
    added: { intro: "new introduction" }, removed: { secret: "old secret" },
    changed: { name: { from: "old name", to: "new name" } },
  },
};

function server(options: { failList?: boolean; failDiff?: boolean; failApply?: boolean; changed?: boolean } = {}) {
  let reads = 0;
  vi.mocked(api).mockImplementation(async (path, init) => {
    if (path === BASE) {
      if (options.failList) throw new Error("list failed");
      return [{ node_id: "char", pinned_version: 1, latest_version: 2 }];
    }
    if (path === `${BASE}/char/diff`) {
      if (options.failDiff) throw new Error("diff failed");
      reads++;
      return { ...DIFF, to: options.changed && reads > 1 ? 3 : 2 };
    }
    if (path === `${BASE}/char/apply` && init?.method === "POST") {
      if (options.failApply) throw new Error("apply failed");
      return DIFF;
    }
    throw new Error(`Unexpected request: ${path}`);
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={qc}><RefUpdatesPanel workId="work" /></QueryClientProvider>);
}

async function review() {
  fireEvent.click(await screen.findByRole("button", { name: i18n.t("refs.review") }));
  await screen.findByText('"new name"');
}

const applies = () => vi.mocked(api).mock.calls.filter(([, init]) => init?.method === "POST");

describe("reference update review", () => {
  beforeEach(async () => { vi.mocked(api).mockReset(); await i18n.changeLanguage("ko"); });

  it("loads diff only on request and shows versions plus additions, removals and changes", async () => {
    server();
    await screen.findByText("char");
    expect(api).not.toHaveBeenCalledWith(`${BASE}/char/diff`);
    expect(screen.queryByRole("button", { name: i18n.t("work.refApply") })).not.toBeInTheDocument();
    await review();
    expect(screen.getByText('"old name"')).toBeInTheDocument();
    expect(screen.getByText('"new introduction"')).toBeInTheDocument();
    expect(screen.getByText('"old secret"')).toBeInTheDocument();
    expect(screen.getAllByText(i18n.t("refs.versions", { from: 1, to: 2 }))).toHaveLength(2);
    expect(applies()).toHaveLength(0);
  });

  it("rechecks the reviewed version before posting apply", async () => {
    server(); await review();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("work.refApply") }));
    await waitFor(() => expect(applies()).toHaveLength(1));
    expect(applies()[0][0]).toBe(`${BASE}/char/apply`);
    const paths = vi.mocked(api).mock.calls.map(([path]) => path);
    expect(paths.slice(0, 4)).toEqual([BASE, `${BASE}/char/diff`, `${BASE}/char/diff`, `${BASE}/char/apply`]);
  });

  it("requires a new review when the source version changes", async () => {
    server({ changed: true }); await review();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("work.refApply") }));
    await screen.findByText(i18n.t("refs.changed"));
    expect(applies()).toHaveLength(0);
    expect(screen.getByText(i18n.t("refs.versions", { from: 1, to: 3 }))).toBeInTheDocument();
  });

  it("blocks apply on diff failure", async () => {
    server({ failDiff: true });
    fireEvent.click(await screen.findByRole("button", { name: i18n.t("refs.review") }));
    await screen.findByRole("alert");
    expect(screen.getByRole("button", { name: i18n.t("work.refApply") })).toBeDisabled();
    expect(applies()).toHaveLength(0);
  });

  it("reports a failed list instead of claiming there are no updates", async () => {
    server({ failList: true }); await screen.findByRole("alert");
    expect(screen.queryByText(i18n.t("work.refNone"))).not.toBeInTheDocument();
  });

  it("reports apply failure", async () => {
    server({ failApply: true }); await review();
    fireEvent.click(screen.getByRole("button", { name: i18n.t("work.refApply") }));
    await screen.findByText(i18n.t("refs.applyFailed"));
  });
});
