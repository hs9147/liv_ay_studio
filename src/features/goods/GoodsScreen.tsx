// 굿즈 — 작품마다 무엇을 낼 수 있고, 그중 **인쇄가 안 되는 것이 몇 개인가.**
//
// 목록이 세는 것은 굿즈 수와 "인쇄 준비 안 된" 수 둘이다. 후자를 안 세면 300DPI 판정이
// 항목 안에 숨어서, 굿즈가 스무 개쯤 되면 아무도 안 본다.
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import {
  StudioNode, publishableWorks, useNodes, workLabel, workPlaces,
} from "../nodes/useNodes";
import { GoodsItem, checkResolution, productOf } from "./products";

/** 인쇄 규격에 닿지 못하는 항목 수. 크기를 모르는 것도 여기 센다 — 모르는 것은 통과가 아니다. */
export function notPrintReady(goods: GoodsItem[], assets: StudioNode[]): number {
  const byId = new Map(assets.map((a) => [a.node_id, a]));
  return goods.filter((g) => {
    const product = productOf(g.product);
    if (!product) return true;
    return !checkResolution(byId.get(g.asset ?? ""), product).ok;
  }).length;
}

export function GoodsScreen() {
  const { t } = useTranslation();
  const { data: works, isPending, isError } = useNodes("work");
  // 역할 판정을 화면마다 다시 하면 갈린다 — 한 곳에서 받는다.
  const places = workPlaces(works);
  const { data: assets } = useNodes("asset");

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("goods.loadFailed")}</p>;

  return (
    <section className="goods-screen">
      <h2>{t("goods.title")}</h2>
      <p>{t("goods.description")}</p>
      <p className="goods-gate">{t("goods.orderGate")}</p>

      {works && works.length === 0 && <p>{t("goods.noWorks")}</p>}

      <ul>
        {/* 담는 작품(series)은 씬도 컷도 없다 — 목록에 서면 빈 줄이 된다.
              낼 수 있는 것만 세운다: 회차와 홀로 선 작품. */}
        {publishableWorks(works).map((work) => {
          const goods = (work.goods as GoodsItem[] | undefined) ?? [];
          const short = notPrintReady(goods, assets ?? []);
          return (
            <li key={work.node_id}>
              <Link to={`/nodes/${work.node_id}`}>
                {workLabel(work, places, t("nodes.untitled"))}
              </Link>
              <span className="goods-count">{t("goods.count", { count: goods.length })}</span>
              {goods.length === 0 ? (
                <span className="goods-empty">{t("goods.noneYet")}</span>
              ) : short > 0 ? (
                <span className="goods-short">{t("goods.shortCount", { count: short })}</span>
              ) : (
                <span className="goods-ok">{t("goods.allReady")}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
