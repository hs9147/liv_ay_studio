// 굿즈 구성 — 판정이 화면에 나오는가, 그리고 없는 버튼을 두지 않는가.
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../../i18n";
import { StudioNode } from "../nodes/useNodes";
import { GoodsPanel } from "./GoodsPanel";
import { GoodsItem } from "./products";

const BIG = {
  node_id: "nd_a1", type: "asset", owner_uid: "u", version: 1, order: 0, updated_at: "t",
  kind: "illustration", gcs_url: "https://x/a.png", width: 4000, height: 6000,
} as StudioNode;
const SMALL = {
  node_id: "nd_a2", type: "asset", owner_uid: "u", version: 1, order: 1, updated_at: "t",
  kind: "illustration", gcs_url: "https://x/b.png", width: 325, height: 502,
} as StudioNode;
const NO_SIZE = {
  node_id: "nd_a3", type: "asset", owner_uid: "u", version: 1, order: 2, updated_at: "t",
  kind: "illustration", gcs_url: "https://x/c.png",
} as StudioNode;
// 배경은 굿즈 대상이 아니다.
const BACKGROUND = {
  node_id: "nd_a4", type: "asset", owner_uid: "u", version: 1, order: 3, updated_at: "t",
  kind: "background", gcs_url: "https://x/bg.png", width: 4000, height: 6000,
} as StudioNode;

function item(asset: string | null): GoodsItem {
  return { goods_id: "gd_1", product: "photo_card", asset, title: "리나 카드" };
}

function renderPanel(goods: GoodsItem[]) {
  const onChange = vi.fn();
  render(<GoodsPanel value={goods} assets={[BIG, SMALL, NO_SIZE, BACKGROUND]} onChange={onChange} />);
  return onChange;
}

describe("굿즈 구성", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("ko");
    vi.restoreAllMocks();
  });

  it("주문 게이트를 화면에서 말한다 — 없는 버튼을 찾게 두지 않는다", () => {
    renderPanel([]);
    expect(screen.getByText(i18n.t("goods.orderGate"))).toBeInTheDocument();
  });

  it("해상도가 충분하면 인쇄 가능이라고 말한다", () => {
    renderPanel([item("nd_a1")]);
    expect(screen.getByText(/인쇄 가능/)).toBeInTheDocument();
  });

  it("모자라면 몇 배가 필요한지까지 말한다", () => {
    // "부족하다"만 말하면 작가는 무엇을 해야 할지 모른다.
    renderPanel([item("nd_a2")]);
    expect(screen.getByText(i18n.t("goods.printShort", { dpi: 150, scale: 2 }))).toBeInTheDocument();
  });

  it("크기를 모르는 그림은 통과로 그리지 않는다", () => {
    renderPanel([item("nd_a3")]);
    expect(screen.getByText(i18n.t("goods.unknownSize"))).toBeInTheDocument();
  });

  it("상품을 바꾸면 판정도 따라 바뀐다", () => {
    // 카드에 되는 그림이 티셔츠엔 안 된다.
    const onChange = renderPanel([{ ...item("nd_a1"), product: "photo_card" }]);
    fireEvent.change(screen.getByLabelText(i18n.t("goods.product")), { target: { value: "tshirt" } });
    expect(onChange).toHaveBeenCalledWith([expect.objectContaining({ product: "tshirt" })]);
  });

  it("배경 에셋은 고를 수 없다", () => {
    renderPanel([item(null)]);
    const options = [...screen.getByLabelText(i18n.t("goods.asset")).querySelectorAll("option")];
    expect(options.map((o) => o.value)).toEqual(["", "nd_a1", "nd_a2", "nd_a3"]);
  });

  it("굿즈를 더한다 — 그림은 나중에 고른다", () => {
    const onChange = renderPanel([]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("goods.add") }));
    expect(onChange).toHaveBeenCalledWith([
      expect.objectContaining({ goods_id: "gd_1", asset: null }),
    ]);
  });

  it("굿즈를 지운다", () => {
    const onChange = renderPanel([item("nd_a1")]);
    fireEvent.click(screen.getByRole("button", { name: i18n.t("goods.remove") }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
