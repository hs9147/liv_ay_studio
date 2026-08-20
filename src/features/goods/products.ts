// POD 굿즈 — 상품별 인쇄 규격과, 고른 그림이 그 규격에 **닿는가**.
//
// 이 파일의 값어치는 판정 하나에 있다. 굿즈에서 조용히 실패하는 것은 해상도다:
// 화면에서 멀쩡한 그림이 인쇄에서 뭉개지고, 그 사실은 실물이 와야 안다. 에셋 노드가
// 이미 width/height를 들고 있으므로 **주문 전에** 말할 수 있다.
//
// 여기 없는 것: 누끼(rembg)·업스케일(Real-ESRGAN)·3D 목업(Three.js). 앞의 둘은 워커
// 일이고, 3D 목업은 `.gltf` 상품 모델이 있어야 한다(§5.2 스택). 그래서 미리보기는
// 평면이고, 부족한 해상도는 **얼마나 부족한지 말해 주는 것**까지 한다.

export type ProductId = "acrylic_stand" | "photo_card" | "tshirt" | "mug";

export interface Product {
  id: ProductId;
  /** 인쇄 영역 실치수(mm). 재단 여백은 별도 — 아래 SAFE_MARGIN_RATIO로 본다. */
  widthMm: number;
  heightMm: number;
}

export const PRODUCTS: Product[] = [
  { id: "acrylic_stand", widthMm: 100, heightMm: 150 },
  { id: "photo_card", widthMm: 55, heightMm: 85 },
  { id: "tshirt", widthMm: 280, heightMm: 380 },
  { id: "mug", widthMm: 200, heightMm: 90 },
];

/** 인쇄 최소 해상도. 업계 관례이고, POD 업체마다 더 높을 수 있다(계약 시 확인). */
export const MIN_DPI = 300;
const MM_PER_INCH = 25.4;
/** 재단이 먹는 가장자리 비율 — 이 안쪽이 안전 영역이다. 미리보기의 점선이 이것. */
export const SAFE_MARGIN_RATIO = 0.05;

export interface GoodsItem {
  goods_id: string;
  product: ProductId;
  /** 인쇄에 쓸 에셋 node_id. 안 고르면 판정할 것도 없다. */
  asset: string | null;
  title: string;
}

export function productOf(id: string): Product | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

/** 이 상품을 300DPI로 뽑으려면 몇 픽셀이 필요한가. */
export function requiredPixels(product: Product): { width: number; height: number } {
  return {
    width: Math.ceil((product.widthMm / MM_PER_INCH) * MIN_DPI),
    height: Math.ceil((product.heightMm / MM_PER_INCH) * MIN_DPI),
  };
}

export interface Verdict {
  /** 판정할 수 없는 상태 — 에셋을 안 골랐거나 크기를 모른다. "괜찮다"와 다르다. */
  unknown: boolean;
  ok: boolean;
  /** 이 그림을 상품 크기로 늘렸을 때 실제로 나오는 DPI (짧은 쪽 기준). */
  dpi: number;
  /** 300DPI가 되려면 몇 배로 키워야 하는가. 충분하면 1. */
  scale: number;
}

/**
 * 그림 하나가 상품 하나의 인쇄 규격에 닿는지.
 *
 * 짧은 쪽 기준으로 본다 — 한 축만 넉넉해도 인쇄는 모자란 축에서 뭉개진다.
 * 크기를 모르는 에셋은 **모른다고** 답한다. 모르는 것을 통과로 처리하면 이 판정이
 * 있으나 마나 해진다.
 */
export function checkResolution(
  asset: Record<string, unknown> | undefined,
  product: Product,
): Verdict {
  const w = typeof asset?.width === "number" ? asset.width : 0;
  const h = typeof asset?.height === "number" ? asset.height : 0;
  if (!w || !h) return { unknown: true, ok: false, dpi: 0, scale: 0 };

  const dpi = Math.floor(
    Math.min(w / (product.widthMm / MM_PER_INCH), h / (product.heightMm / MM_PER_INCH)),
  );
  const scale = dpi >= MIN_DPI ? 1 : Math.round((MIN_DPI / dpi) * 10) / 10;
  return { unknown: false, ok: dpi >= MIN_DPI, dpi, scale };
}

export function nextGoodsId(goods: GoodsItem[]): string {
  const max = goods.reduce((m, g) => {
    const n = Number(/^gd_(\d+)$/.exec(g.goods_id)?.[1]);
    return Number.isFinite(n) && n > m ? n : m;
  }, 0);
  return `gd_${max + 1}`;
}
