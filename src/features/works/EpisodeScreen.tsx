// 한 회차 — **실제 작업이 일어나는 자리.**
//
// 여기서 새로 만드는 것은 없다. 회차가 데리고 있는 씬을 고르게 하고(사건 → 씬),
// 매체별 화면으로 내보낸다. 만드는 자리를 여기 또 두면 웹툰을 두 곳에서 만들 수 있게
// 되고, 그러면 어느 쪽이 정본인지 흐려진다 — `ScenePicker`를 세울 때와 같은 판단이다.
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import { ScenePicker } from "../nodes/ScenePicker";
import { StudioNode, nodeLabel, useNodes, workLabel, workPlaces, workScenes } from "../nodes/useNodes";
import { Cut } from "../comics/cuts";
import { Shot } from "../reels/shots";

const cutCount = (scene: StudioNode) => ((scene.cuts as Cut[] | undefined) ?? []).length;
const shotCount = (scene: StudioNode) => ((scene.shots as Shot[] | undefined) ?? []).length;

export function EpisodeScreen() {
  const { t } = useTranslation();
  const { workId = "", episodeId = "" } = useParams();
  const { data: all, isPending, isError } = useNodes();

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("works.loadFailed")}</p>;

  const nodes = all ?? [];
  const work = nodes.find((n) => n.node_id === workId && n.type === "work");
  const episode = nodes.find((n) => n.node_id === episodeId && n.type === "work");
  if (!work || !episode) return <p role="alert">{t("works.notFound")}</p>;

  const scenes = workScenes(episode, nodes);
  const cuts = scenes.reduce((n, s) => n + cutCount(s), 0);
  const shots = scenes.reduce((n, s) => n + shotCount(s), 0);

  return (
    <section className="episode-screen">
      <Link to={`/works/${work.node_id}`}>{nodeLabel(work) || t("nodes.untitled")}</Link>
      <h2>{workLabel(episode, workPlaces(nodes), t("nodes.untitled"))}</h2>

      {/* 씬이 없으면 고를 것도 만들 것도 없다 — 어디서 씬이 생기는지 말한다. */}
      {scenes.length === 0 && <p>{t("works.episodeEmpty")}</p>}

      <ScenePicker
        work={episode}
        all={nodes}
        countOf={cutCount}
        countKey="comics.cuts"
      />

      {/* 매체 화면으로 — 만드는 것은 거기서 한다. */}
      <div className="episode-media">
        <Link to={`/comics/${episode.node_id}`}>
          {t("works.openComics", { count: cuts })}
        </Link>
        <Link to={`/reels/${episode.node_id}`}>
          {t("works.openReels", { count: shots })}
        </Link>
        <Link to={`/nodes/${episode.node_id}`}>{t("works.editEpisode")}</Link>
      </div>
    </section>
  );
}
