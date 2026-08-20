// 평면 목업 — 상품 비율 상자 + 그림 + 안전 영역 점선.
//
// 3D 목업(§5.2 스택: Three.js + `.gltf` 상품 모델)은 아직 없다. 없는 것을 3D처럼
// 보이게 만들 이유가 없어서, 지금 답할 수 있는 것만 답한다: **이 비율에 이 그림을
// 넣으면 어디가 잘리는가**, 그리고 재단선 안쪽에 들어가 있는가.
import { useTranslation } from "react-i18next";

import { StudioNode } from "../nodes/useNodes";
import { Product, SAFE_MARGIN_RATIO } from "./products";

export function GoodsMockup({ product, asset }: { product: Product; asset?: StudioNode }) {
  const { t } = useTranslation();
  const url = typeof asset?.gcs_url === "string" ? asset.gcs_url : "";
  const inset = `${SAFE_MARGIN_RATIO * 100}%`;

  return (
    <figure
      className="goods-mockup"
      style={{ aspectRatio: `${product.widthMm} / ${product.heightMm}` }}
      data-product={product.id}
    >
      {url ? (
        <img src={url} alt={t(`goods.productName.${product.id}`)} loading="lazy" />
      ) : (
        <span className="goods-mockup-empty">{t("goods.noAsset")}</span>
      )}
      {/* 재단이 먹는 가장자리. 이 안쪽에 중요한 것이 들어가야 한다. */}
      <span className="goods-safe-area" style={{ inset }} />
      <figcaption>
        {t("goods.size", { width: product.widthMm, height: product.heightMm })}
      </figcaption>
    </figure>
  );
}
