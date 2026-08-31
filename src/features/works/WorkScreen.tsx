// 한 작품 — 회차가 서는 자리.
//
// 회차를 더하는 것은 **한 요청이다.** 노드를 세우고 작품에 잇는 두 일을 서버가 함께
// 하고, 잇지 못하면 세운 것도 도로 지운다 — 사이에서 끊겨 미아가 남던 자리다.
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";

import {
  episodesOf, nodeLabel, refIds, useAddEpisode, useNodes, useSaveNode, workScenes,
} from "../nodes/useNodes";

export function WorkScreen() {
  const { t } = useTranslation();
  const { workId = "" } = useParams();
  const { data: all, isPending, isError } = useNodes();
  const addEpisode = useAddEpisode();
  const saveNode = useSaveNode();
  const [title, setTitle] = useState("");
  const [failed, setFailed] = useState(false);

  if (isPending) return <p>{t("common.loading")}</p>;
  if (isError) return <p role="alert">{t("works.loadFailed")}</p>;

  const work = (all ?? []).find((n) => n.node_id === workId && n.type === "work");
  if (!work) return <p role="alert">{t("works.notFound")}</p>;

  const episodes = episodesOf(work, all ?? []);

  const runAddEpisode = async () => {
    setFailed(false);
    try {
      // 매체(kind)와 「n화」 기본 제목은 서버가 정한다 — 작품이 아는 것이라서.
      await addEpisode.mutateAsync({ workId: work.node_id, title: title.trim() || undefined });
      setTitle("");
    } catch {
      setFailed(true);
    }
  };

  /** 회차를 뺀다 — **지우는 것이 아니다.** refs에서만 내리고 노드는 남는다.
   *  (부모가 참조하는 동안 서버는 삭제를 막는다. 빼야 지울 수 있다.) */
  const removeEpisode = async (episodeId: string) => {
    if (!window.confirm(t("works.removeConfirm"))) return;
    setFailed(false);
    try {
      await saveNode.mutateAsync({
        nodeId: work.node_id,
        baseUpdatedAt: work.updated_at,
        data: {
          refs: refIds(work).filter((id) => id !== episodeId).map((node_id) => ({ node_id })),
        },
      });
    } catch {
      setFailed(true);
    }
  };

  const busy = addEpisode.isPending || saveNode.isPending;

  return (
    <section className="work-screen">
      <Link to="/works">{t("works.title")}</Link>
      <h2>{nodeLabel(work) || t("nodes.untitled")}</h2>
      <p>{t("works.episodeDescription")}</p>

      <div className="new-episode">
        <label htmlFor="new-episode-title">{t("works.newEpisode")}</label>
        <input
          id="new-episode-title"
          value={title}
          placeholder={t("works.episodeDefault", { no: episodes.length + 1 })}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") runAddEpisode(); }}
        />
        <button type="button" disabled={busy} onClick={runAddEpisode}>
          {t("works.addEpisode")}
        </button>
      </div>
      {failed && <p role="alert">{t("works.addEpisodeFailed")}</p>}

      {episodes.length === 0 && <p>{t("works.noEpisodes")}</p>}

      <ol className="episode-list">
        {episodes.map((episode, i) => (
          <li key={episode.node_id}>
            <Link to={`/works/${work.node_id}/${episode.node_id}`}>
              {t("works.episodeNo", { no: i + 1 })} · {nodeLabel(episode) || t("nodes.untitled")}
            </Link>
            <span className="work-count">
              {(() => {
                const scenes = workScenes(episode, all ?? []).length;
                return scenes > 0 ? t("works.scenes", { count: scenes }) : t("works.noScenes");
              })()}
            </span>
            <button type="button" disabled={busy} onClick={() => removeEpisode(episode.node_id)}>
              {t("works.removeEpisode")}
            </button>
          </li>
        ))}
      </ol>

      {/* 작품 자신도 노드다 — 제목·시놉시스·발행 설정은 노드 편집기에서 고친다. */}
      <Link to={`/nodes/${work.node_id}`}>{t("works.editWork")}</Link>
    </section>
  );
}
