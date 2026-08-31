// 굿즈 목록 — 인쇄가 안 되는 항목이 몇 개인지 목록에서 보이는가.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../shared/firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../../shared/api/client", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../shared/api/client")>();
  return { ...mod, api: vi.fn() };
});

import { api } from "../../shared/api/client";
import i18n from "../../i18n";
import { EPISODE, EPISODE_LABEL, SERIES, SERIES_LABEL } from "../../test/hierarchy";
import { GoodsScreen } from "./GoodsScreen";

const BIG = {
  node_id: "nd_a1", type: "asset", owner_uid: "u", version: 1, order: 0, updated_at: "t",
  kind: "illustration", gcs_url: "https://x/a.png", width: 4000, height: 6000,
};
const SMALL = { ...BIG, node_id: "nd_a2", width: 200, height: 300 };

const MIXED = {
  node_id: "nd_w1", type: "work", owner_uid: "u", version: 1, order: 0, updated_at: "t",
  title: "달빛 아래",
  goods: [
    { goods_id: "gd_1", product: "photo_card", asset: "nd_a1", title: "카드" },
    { goods_id: "gd_2", product: "tshirt", asset: "nd_a2", title: "티셔츠" },
  ],
};
const READY = {
  node_id: "nd_w2", type: "work", owner_uid: "u", version: 1, order: 1, updated_at: "t",
  title: "모두 준비됨",
  goods: [{ goods_id: "gd_1", product: "photo_card", asset: "nd_a1", title: "카드" }],
};
const EMPTY = {
  node_id: "nd_w3", type: "work", owner_uid: "u", version: 1, order: 2, updated_at: "t",
  title: "굿즈 없음",
};

function server(works: unknown[]) {
  vi.mocked(api).mockImplementation((path: string) =>
    Promise.resolve(path.includes("type=work") ? works : [BIG, SMALL]));
}

function renderScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <GoodsScreen />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("굿즈 목록 — 작품과 회차", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("담는 작품은 목록에 서지 않고, 회차가 작품 이름과 함께 선다", async () => {
    server([SERIES, EPISODE]);
    renderScreen();

    expect(await screen.findByText(EPISODE_LABEL)).toBeInTheDocument();
    expect(screen.queryByText(SERIES_LABEL)).toBeNull();
  });
});

describe("굿즈 목록", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("인쇄 준비가 안 된 항목 수를 목록에서 센다", async () => {
    // 항목 안에만 두면 굿즈가 스무 개일 때 아무도 안 본다.
    server([MIXED, READY, EMPTY]);
    renderScreen();

    await waitFor(() => expect(screen.getByText("달빛 아래")).toBeInTheDocument());
    expect(screen.getByText(i18n.t("goods.shortCount", { count: 1 }))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("goods.allReady"))).toBeInTheDocument();
    expect(screen.getByText(i18n.t("goods.noneYet"))).toBeInTheDocument();
  });

  it("굿즈 수를 센다", async () => {
    server([MIXED]);
    renderScreen();
    await waitFor(() =>
      expect(screen.getByText(i18n.t("goods.count", { count: 2 }))).toBeInTheDocument());
  });

  it("주문 게이트를 여기서도 말한다", async () => {
    server([]);
    renderScreen();
    await waitFor(() => expect(screen.getByText(i18n.t("goods.orderGate"))).toBeInTheDocument());
    expect(screen.getByText(i18n.t("goods.noWorks"))).toBeInTheDocument();
  });
});
