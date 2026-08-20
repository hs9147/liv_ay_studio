// 인쇄 규격 판정 — 굿즈에서 조용히 실패하는 것은 해상도다.
import { describe, expect, it } from "vitest";

import { MIN_DPI, checkResolution, nextGoodsId, productOf, requiredPixels } from "./products";

const CARD = productOf("photo_card")!;
const MUG = productOf("mug")!;

describe("인쇄 규격", () => {
  it("300DPI 기준 필요 픽셀을 낸다", () => {
    // 55×85mm → 55/25.4*300 = 649.6 → 650
    expect(requiredPixels(CARD)).toEqual({ width: 650, height: 1004 });
  });

  it("올림한다 — 반 픽셀 모자란 것도 모자란 것이다", () => {
    expect(requiredPixels(MUG).width).toBe(2363);
  });
});

describe("해상도 판정", () => {
  it("충분하면 통과하고 배율은 1", () => {
    const v = checkResolution({ width: 700, height: 1100 }, CARD);
    expect(v.ok).toBe(true);
    expect(v.dpi).toBeGreaterThanOrEqual(MIN_DPI);
    expect(v.scale).toBe(1);
  });

  it("모자라면 몇 배가 필요한지 말한다", () => {
    const v = checkResolution({ width: 325, height: 502 }, CARD);   // 딱 절반
    expect(v.ok).toBe(false);
    expect(v.scale).toBe(2);
  });

  it("짧은 쪽으로 판정한다 — 한 축만 넉넉한 그림에 속지 않는다", () => {
    // 가로는 넘치고 세로가 모자란 그림. 인쇄는 모자란 축에서 뭉개진다.
    const v = checkResolution({ width: 4000, height: 502 }, CARD);
    expect(v.ok).toBe(false);
  });

  it("크기를 모르는 에셋은 모른다고 답한다 — 통과가 아니다", () => {
    for (const asset of [undefined, {}, { width: 700 }, { width: 700, height: 0 }]) {
      const v = checkResolution(asset, CARD);
      expect(v.unknown).toBe(true);
      expect(v.ok).toBe(false);
    }
  });

  it("상품마다 기준이 다르다 — 카드에 되는 그림이 티셔츠엔 안 된다", () => {
    const art = { width: 700, height: 1100 };
    expect(checkResolution(art, CARD).ok).toBe(true);
    expect(checkResolution(art, productOf("tshirt")!).ok).toBe(false);
  });
});

describe("굿즈 id", () => {
  it("지웠다 더해도 번호가 되돌아가지 않는다", () => {
    const goods = [
      { goods_id: "gd_1", product: "mug" as const, asset: null, title: "" },
      { goods_id: "gd_3", product: "mug" as const, asset: null, title: "" },
    ];
    expect(nextGoodsId(goods)).toBe("gd_4");
    expect(nextGoodsId([])).toBe("gd_1");
  });
});
