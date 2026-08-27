// 웹툰·코믹스 — 무엇이 컷으로 짜여 있고, 어느 레이아웃으로 볼 것인가.
//
// 전자책과 같은 자리를 준다(채널 하나). 다른 점은 **컷이 저절로 생기지 않는다**는 것이다 —
// 씬 본문은 있어도 컷은 작가가 초벌을 뽑아 고쳐야 생긴다. 그래서 목록이 세는 것은
// 씬 수가 아니라 컷 수다. 씬만 있고 컷이 0인 작품은 아직 웹툰이 아니다.
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { StudioNode, nodeLabel, useNodes, useSaveNode, workScenes } from "../nodes/useNodes";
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
  const { data: all } = useNodes();

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("comics.loadFailed")}</p>;

  return (
    <section className="comics-screen">
      <h2>{t("comics.title")}</h2>
      <p>{t("comics.description")}</p>

      {works && works.length === 0 && <p>{t("comics.none")}</p>}

      <ul>
        {(works ?? []).map((work) => {
          const cuts = workCuts(work, all ?? []);
          return (
            <li key={work.node_id}>
              <Link to={`/nodes/${work.node_id}`}>{nodeLabel(work) || work.node_id}</Link>
              <span className="comics-count">{t("comics.cuts", { count: cuts.length })}</span>
              {cuts.length === 0 ? (
                // 빈 미리보기를 열어 주는 대신 어디서 만드는지 말한다.
                <span className="comics-empty">{t("comics.noCutsYet")}</span>
              ) : (
                <>
                  <LayoutPicker work={work} />
                  <Link to={`/comics/${work.node_id}`}>{t("comics.preview")}</Link>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
