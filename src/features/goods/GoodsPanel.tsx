// 굿즈 디자인 — 작품 편집 화면의 액션. 어느 그림을 무슨 상품으로 낼 것인가.
//
// 주문 버튼은 없다. POD 파트너 계약(D-2) 전까지 FR-2.4 주문 연동은 착수하지 않기로
// 했고, **켜진 척하는 버튼을 두는 것이 더 나쁘다.** 대신 계약이 정해지면 바로 넘길 수
// 있는 것 — 상품·에셋·인쇄 판정 — 을 지금 만들어 둔다.
import { useTranslation } from "react-i18next";

import { StudioNode } from "../nodes/useNodes";
import { GoodsMockup } from "./GoodsMockup";
import { GoodsItem, PRODUCTS, ProductId, checkResolution, nextGoodsId, productOf } from "./products";

/** 인쇄에 쓸 만한 에셋 종류. 배경은 굿즈로 안 낸다 — 인물·일러스트가 대상이다. */
const PRINTABLE_KINDS = ["character_base", "character_closeup", "illustration", "thumbnail"];

export function GoodsPanel({
  value,
  assets,
  onChange,
}: {
  value: GoodsItem[];
  assets: StudioNode[];
  onChange: (goods: GoodsItem[]) => void;
}) {
  const { t } = useTranslation();
  const goods = value ?? [];
  const printable = assets.filter((a) => PRINTABLE_KINDS.includes(String(a.kind)));
  const byId = new Map(assets.map((a) => [a.node_id, a]));

  const patch = (i: number, next: GoodsItem) =>
    onChange(goods.map((g, idx) => (idx === i ? next : g)));

  return (
    <section className="panel goods">
      <h3>{t("goods.title")}</h3>
      <p>{t("goods.description")}</p>
      {/* 계약 게이트를 화면에서도 말한다. 없는 버튼을 찾게 두지 않는다. */}
      <p className="goods-gate">{t("goods.orderGate")}</p>

      {goods.length === 0 && <p>{t("goods.none")}</p>}

      <ul className="goods-list">
        {goods.map((item, i) => {
          const product = productOf(item.product);
          const verdict = product ? checkResolution(byId.get(item.asset ?? ""), product) : undefined;
          return (
            <li key={item.goods_id} className="goods-item">
              <label>
                <span>{t("goods.itemTitle")}</span>
                <input value={item.title} onChange={(e) => patch(i, { ...item, title: e.target.value })} />
              </label>

              <label>
                <span>{t("goods.product")}</span>
                <select
                  value={item.product}
                  onChange={(e) => patch(i, { ...item, product: e.target.value as ProductId })}
                >
                  {PRODUCTS.map((p) => (
                    <option key={p.id} value={p.id}>{t(`goods.productName.${p.id}`)}</option>
                  ))}
                </select>
              </label>

              <label>
                <span>{t("goods.asset")}</span>
                <select
                  value={item.asset ?? ""}
                  onChange={(e) => patch(i, { ...item, asset: e.target.value || null })}
                >
                  <option value="">{t("goods.noAsset")}</option>
                  {printable.map((a) => (
                    <option key={a.node_id} value={a.node_id}>
                      {`${t(`assets.kind.${String(a.kind)}`)} · ${a.node_id.slice(-6)}`}
                    </option>
                  ))}
                </select>
              </label>

              {product && verdict && (
                <p className={verdict.ok ? "goods-ok" : "goods-short"} role="status">
                  {verdict.unknown
                    ? t("goods.unknownSize")
                    : verdict.ok
                      ? t("goods.printReady", { dpi: verdict.dpi })
                      : t("goods.printShort", { dpi: verdict.dpi, scale: verdict.scale })}
                </p>
              )}

              {product && <GoodsMockup product={product} asset={byId.get(item.asset ?? "")} />}

              <button type="button" onClick={() => onChange(goods.filter((_, idx) => idx !== i))}>
                {t("goods.remove")}
              </button>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() =>
          onChange([...goods, {
            goods_id: nextGoodsId(goods), product: PRODUCTS[0].id, asset: null, title: "",
          }])
        }
      >
        {t("goods.add")}
      </button>
    </section>
  );
}
