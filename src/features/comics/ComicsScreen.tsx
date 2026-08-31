// 웹툰·코믹스 — 무엇이 컷으로 짜여 있고, 어느 레이아웃으로 볼 것인가.
//
// 전자책과 같은 자리를 준다(채널 하나). 다른 점은 **컷이 저절로 생기지 않는다**는 것이다 —
// 씬 본문은 있어도 컷은 작가가 초벌을 뽑아 고쳐야 생긴다. 그래서 목록이 세는 것은
// 씬 수가 아니라 컷 수다. 씬만 있고 컷이 0인 작품은 아직 웹툰이 아니다.
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import {
  StudioNode, publishableWorks, useNodes, useSaveNode, workLabel, workPlaces, workScenes,
} from "../nodes/useNodes";
import { ComicLayout, Cut, LAYOUTS, layoutOf } from "./cuts";

/** 이 작품의 컷 — 씬 순서대로 이어 붙인다. 씬 경계는 컷 경계이기도 하다. */
export function workCuts(work: StudioNode, all: StudioNode[]): Cut[] {
  return workScenes(work, all).flatMap((scene) => (scene.cuts as Cut[] | undefined) ?? []);
}

function LayoutPicker({ work }: { work: StudioNode }) {
  const { t } = useTranslation();
  const saveNode = useSaveNode();
  const current = layoutOf(work);

  const pick = (layout: ComicLayout) => {
    if (layout === current) return;
    // publish_settings는 통째로 덮인다(부분 갱신이 아니다) — 나머지 설정을 들고 간다.
    const settings = (work.publish_settings as Record<string, unknown> | undefined) ?? {};
    saveNode.mutate({
      nodeId: work.node_id,
      baseUpdatedAt: work.updated_at,
      data: { publish_settings: { ...settings, comic_layout: layout } },
    });
  };

  return (
    <span className="comics-layout">
      {LAYOUTS.map((layout) => (
        <button
          key={layout}
          type="button"
          aria-pressed={layout === current}
          disabled={saveNode.isPending}
          onClick={() => pick(layout)}
        >
          {t(`comics.layout.${layout}`)}
        </button>
      ))}
    </span>
  );
}

export function ComicsScreen() {
  const { t } = useTranslation();
  const { data: works, isPending, isError } = useNodes("work");
  // 역할 판정을 화면마다 다시 하면 갈린다 — 한 곳에서 받는다.
  const places = workPlaces(works);
  const { data: all } = useNodes();

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("comics.loadFailed")}</p>;

  return (
    <section className="comics-screen">
      <h2>{t("comics.title")}</h2>
      <p>{t("comics.description")}</p>

      {works && works.length === 0 && <p>{t("comics.none")}</p>}

      <ul>
        {/* 담는 작품(series)은 씬도 컷도 없다 — 목록에 서면 빈 줄이 된다.
              낼 수 있는 것만 세운다: 회차와 홀로 선 작품. */}
        {publishableWorks(works).map((work) => {
          const cuts = workCuts(work, all ?? []);
          return (
            <li key={work.node_id}>
              <Link to={`/nodes/${work.node_id}`}>
                {workLabel(work, places, t("nodes.untitled"))}
              </Link>
              <span className="comics-count">{t("comics.cuts", { count: cuts.length })}</span>
              {/* 컷이 없어도 연다 — 여는 곳이 **만들러 가는 길의 첫 걸음**이기 때문이다
                  (작품 → 사건 → 씬). 레이아웃은 컷이 있어야 고를 것이 생긴다. */}
              {cuts.length === 0 && <span className="comics-empty">{t("comics.noCutsYet")}</span>}
              {cuts.length > 0 && <LayoutPicker work={work} />}
              <Link to={`/comics/${work.node_id}`}>{t("comics.open")}</Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
