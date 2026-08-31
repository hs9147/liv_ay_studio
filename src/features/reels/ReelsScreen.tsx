// 쇼츠 — 무엇이 샷으로 짜여 있고, 대충 몇 초짜리인가.
//
// 컷과 마찬가지로 샷도 저절로 생기지 않는다. 그래서 세는 것은 씬 수가 아니라 샷 수이고,
// 옆에 붙는 것은 **추정 길이**다. 쇼츠에서 길이는 형식 그 자체라서, 60초를 넘겼는지는
// 목록에서 바로 보여야 한다 — 막지는 않는다. 60초는 관례지 규칙이 아니다.
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import {
  StudioNode, publishableWorks, useNodes, workLabel, workPlaces, workScenes,
} from "../nodes/useNodes";
import { SHORTS_LIMIT_SECONDS, Shot, timeline } from "./shots";

/** 이 작품의 샷 — 씬 순서대로. */
export function workShots(work: StudioNode, all: StudioNode[]): Shot[] {
  return workScenes(work, all).flatMap((scene) => (scene.shots as Shot[] | undefined) ?? []);
}

export function ReelsScreen() {
  const { t } = useTranslation();
  const { data: works, isPending, isError } = useNodes("work");
  // 역할 판정을 화면마다 다시 하면 갈린다 — 한 곳에서 받는다.
  const places = workPlaces(works);
  const { data: all } = useNodes();

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("reels.loadFailed")}</p>;

  return (
    <section className="reels-screen">
      <h2>{t("reels.title")}</h2>
      <p>{t("reels.description")}</p>

      {works && works.length === 0 && <p>{t("reels.none")}</p>}

      <ul>
        {/* 담는 작품(series)은 씬도 컷도 없다 — 목록에 서면 빈 줄이 된다.
              낼 수 있는 것만 세운다: 회차와 홀로 선 작품. */}
        {publishableWorks(works).map((work) => {
          const shots = workShots(work, all ?? []);
          const { total } = timeline(shots);
          return (
            <li key={work.node_id}>
              <Link to={`/nodes/${work.node_id}`}>
                {workLabel(work, places, t("nodes.untitled"))}
              </Link>
              <span className="reels-count">{t("reels.shots", { count: shots.length })}</span>
              {/* 샷이 없어도 연다 — 여는 곳이 만들러 가는 길의 첫 걸음이다. */}
              {shots.length === 0 && <span className="reels-empty">{t("reels.noShotsYet")}</span>}
              {shots.length > 0 && (
                <>
                  <span className="reels-length">{t("reels.length", { seconds: total })}</span>
                  {total > SHORTS_LIMIT_SECONDS && (
                    <span className="reels-over">
                      {t("reels.overLimit", { limit: SHORTS_LIMIT_SECONDS })}
                    </span>
                  )}
                </>
              )}
              <Link to={`/reels/${work.node_id}`}>{t("reels.open")}</Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
